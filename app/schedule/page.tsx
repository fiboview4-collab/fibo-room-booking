"use client";

import {
  ACTIVE_BOOKING_STATUSES,
  PURPOSE_TYPE_LABELS,
  PurposeType,
  REQUESTER_LEVEL_SHORT,
  RequesterLevel,
  autoReleaseExpiredBookings,
} from "@/lib/booking";
import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Plus,
  Clock,
  Calendar,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Users,
  MapPin,
  X,
  LayoutGrid,
  List,
  Sparkles,
  ExternalLink,
} from "lucide-react";
import type { GoogleCalendarEventItem } from "@/lib/google-calendar";

const TIMELINE_HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
const TIMELINE_START = 8;
const TIMELINE_END = 21;
const TIMELINE_SPAN = TIMELINE_END - TIMELINE_START; // 13 hours

interface RoomItem {
  id: string;
  name: string;
  floor: number;
  capacity: number;
  type: string;
  status: string;
}

interface ScheduleBooking {
  id: string;
  room: string;
  title: string;
  date: string;
  startHour: number;
  endHour: number;
  startTimeStr: string;
  endTimeStr: string;
  status: string;
  people: number;
  bookedBy?: string;
  requesterLevel?: string;
  purposeType?: string;
  courseName?: string;
  needAircon?: boolean;
}

interface SelectedEventDetail {
  source: "gcal" | "booking";
  title: string;
  roomLabel: string;
  calendarName?: string;
  date: string;
  timeRange: string;
  statusLabel: string;
  location?: string;
  people?: number;
  bookedBy?: string;
  requesterLevel?: string;
  purposeType?: string;
  courseName?: string;
  needAircon?: boolean;
}

function getBangkokDateStr(offsetDays = 0): string {
  const now = new Date();
  const bangkokStr = now.toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
  if (offsetDays === 0) return bangkokStr;
  const [y, m, d] = bangkokStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return dt.toISOString().split("T")[0];
}

function shiftIsoDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().split("T")[0];
}

function formatThaiDateLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("th-TH", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getBangkokNowDecimal(): { hourDecimal: number; currentHour: number; timeStr: string } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  const second = Number(parts.find((p) => p.type === "second")?.value ?? "0");
  const normHour = hour === 24 ? 0 : hour;

  return {
    hourDecimal: normHour + minute / 60,
    currentHour: normHour,
    timeStr: `${String(normHour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:${String(
      second
    ).padStart(2, "0")}`,
  };
}

export default function SchedulePage() {
  const router = useRouter();
  const todayBangkok = getBangkokDateStr(0);
  const tomorrowBangkok = getBangkokDateStr(1);

  const [rooms, setRooms] = useState<RoomItem[]>([]);
  const [bookings, setBookings] = useState<ScheduleBooking[]>([]);
  const [gcalEvents, setGcalEvents] = useState<GoogleCalendarEventItem[]>([]);
  const [gcalConfigured, setGcalConfigured] = useState<boolean | null>(null);
  const [gcalLoading, setGcalLoading] = useState<boolean>(true);
  const [floorFilter, setFloorFilter] = useState<number | "all">("all");
  const [selectedDate, setSelectedDate] = useState<string>(todayBangkok);
  const [viewMode, setViewMode] = useState<"timeline" | "agenda">("timeline");
  const [activeTab, setActiveTab] = useState<"gcal" | "date_bookings" | "all_bookings">("gcal");
  const [selectedEvent, setSelectedEvent] = useState<SelectedEventDetail | null>(null);

  const [currentHour, setCurrentHour] = useState<number>(new Date().getHours());
  const [currentTimeStr, setCurrentTimeStr] = useState<string>("");

  const fetchGoogleCalendar = async (dateStr: string) => {
    setGcalLoading(true);
    try {
      const res = await fetch(`/api/calendar?date=${encodeURIComponent(dateStr)}`, {
        cache: "no-store",
      });
      const data = await res.json();
      setGcalConfigured(Boolean(data.configured));
      setGcalEvents(Array.isArray(data.events) ? data.events : []);
    } catch (err) {
      console.error("Failed to load Google Calendar events:", err);
      setGcalEvents([]);
    } finally {
      setGcalLoading(false);
    }
  };

  const fetchScheduleData = async () => {
    try {
      await autoReleaseExpiredBookings();
      const { data: roomsData } = await supabase
        .from("rooms")
        .select("*")
        .order("id", { ascending: true });

      if (roomsData && roomsData.length > 0) {
        const filteredRooms = roomsData.filter((r: any) => {
          const upper = String(r.id || "").toUpperCase();
          return !upper.startsWith("SB-") && !upper.startsWith("FIBO-");
        });
        setRooms(
          filteredRooms.map((r: any) => ({
            id: r.id,
            name: r.name || r.id.toUpperCase(),
            floor: Number(r.floor) || Number(String(r.id).replace(/\D/g, "")[0]) || 3,
            capacity: r.capacity || 8,
            type: r.type || "Room",
            status: r.status || "available",
          }))
        );
      } else {
        setRooms([
          { id: "FB201", name: "FB201", floor: 2, capacity: 40, type: "Lecture Room", status: "available" },
          { id: "FB202", name: "FB202", floor: 2, capacity: 50, type: "Training Room", status: "available" },
          { id: "FB304", name: "FB304", floor: 3, capacity: 10, type: "Studio", status: "available" },
          { id: "FB306", name: "FB306", floor: 3, capacity: 6, type: "Computer Room", status: "available" },
        ]);
      }

      const { data: bookingsData, error } = await supabase
        .from("bookings")
        .select("*")
        .in("status", [...ACTIVE_BOOKING_STATUSES])
        .order("start_time", { ascending: true });

      if (error) {
        console.error("Schedule fetch error:", error);
        return;
      }

      if (bookingsData) {
        const mapped: ScheduleBooking[] = bookingsData
          .filter((b: any) => b.status !== "cancelled" && b.status !== "expired")
          .map((b: any) => {
            const start = new Date(b.start_time);
            const end = new Date(b.end_time);

            const localDateStr = start.toLocaleDateString("en-CA", {
              timeZone: "Asia/Bangkok",
            });

            const startParts = new Intl.DateTimeFormat("en-GB", {
              timeZone: "Asia/Bangkok",
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            }).formatToParts(start);
            const endParts = new Intl.DateTimeFormat("en-GB", {
              timeZone: "Asia/Bangkok",
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            }).formatToParts(end);

            const sh = Number(startParts.find((p) => p.type === "hour")?.value ?? "0");
            const sm = Number(startParts.find((p) => p.type === "minute")?.value ?? "0");
            const eh = Number(endParts.find((p) => p.type === "hour")?.value ?? "0");
            const em = Number(endParts.find((p) => p.type === "minute")?.value ?? "0");

            const startH = (sh === 24 ? 0 : sh) + sm / 60;
            const endH = (eh === 24 ? 0 : eh) + em / 60;

            return {
              id: b.id,
              room: String(b.room_id || "").toUpperCase(),
              title: b.title || "การประชุม",
              date: localDateStr,
              startHour: startH,
              endHour: endH > startH ? endH : startH + 1,
              startTimeStr: `${String(sh === 24 ? 0 : sh).padStart(2, "0")}:${String(sm).padStart(2, "0")}`,
              endTimeStr: `${String(eh === 24 ? 0 : eh).padStart(2, "0")}:${String(em).padStart(2, "0")}`,
              status: b.status || "pending",
              people: b.people || b.attendees || 1,
              bookedBy: b.booked_by || undefined,
              requesterLevel: b.requester_level || undefined,
              purposeType: b.purpose_type || undefined,
              courseName: b.course_name || undefined,
              needAircon: Boolean(b.need_aircon),
            };
          });

        setBookings(mapped);
      }
    } catch (err) {
      console.error("Error loading schedule:", err);
    }
  };

  useEffect(() => {
    fetchScheduleData();

    const updateClock = () => {
      const nowInfo = getBangkokNowDecimal();
      setCurrentHour(nowInfo.currentHour);
      setCurrentTimeStr(nowInfo.timeStr);
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);

    const channel = supabase
      .channel("schedule-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "bookings" },
        () => fetchScheduleData()
      )
      .subscribe();

    return () => {
      clearInterval(timer);
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    fetchGoogleCalendar(selectedDate);
  }, [selectedDate]);

  const availableFloors = Array.from(new Set(rooms.map((r) => r.floor))).sort(
    (a, b) => a - b
  );

  const visibleRooms = rooms.filter(
    (r) => floorFilter === "all" || r.floor === floorFilter
  );

  const maxBookDateBangkok = getBangkokDateStr(180);
  const bookingsForDate = bookings.filter((b) => b.date === selectedDate);
  const canBookOnSelectedDate =
    selectedDate >= todayBangkok && selectedDate <= maxBookDateBangkok;

  const handleQuickBookSlot = (roomId: string, hr: number) => {
    if (!canBookOnSelectedDate) return;
    const startParam = `${String(hr).padStart(2, "0")}:00`;
    router.push(
      `/?bookRoom=${encodeURIComponent(roomId)}&date=${encodeURIComponent(
        selectedDate
      )}&start=${encodeURIComponent(startParam)}`
    );
  };

  return (
    <div translate="no" className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-[1550px] w-full mx-auto">
      {/* Hero Header Banner */}
      <div className="fibo-fade-up rounded-3xl p-5 sm:p-7 text-white bg-gradient-to-r from-slate-950 via-slate-900 to-orange-950 border border-slate-800 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-1 bg-white/10 hover:bg-white/20 text-slate-200 rounded-full text-[11px] font-semibold transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              หน้าหลัก
            </Link>
            <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-2.5 py-1 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 fibo-live-dot" />
              LIVE TIMELINE + GCAL SYNC
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
            Room Schedule Timeline
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            ตรวจสอบตารางห้องเรียนและคิวการจองแบบเรียลไทม์ —{" "}
            <span className="text-orange-300 font-semibold">
              {formatThaiDateLabel(selectedDate)}
            </span>
          </p>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {currentTimeStr && (
            <div className="inline-flex items-center gap-1.5 bg-white/10 border border-white/15 text-slate-100 px-3.5 py-2 rounded-xl text-xs font-mono font-semibold">
              <Clock className="w-3.5 h-3.5 text-orange-400" />
              {currentTimeStr} น.
            </div>
          )}

          {/* Quick Date Switcher */}
          <div className="inline-flex items-center bg-white/10 border border-white/15 rounded-xl p-1 gap-1">
            <button
              type="button"
              onClick={() => setSelectedDate(shiftIsoDate(selectedDate, -1))}
              title="วันก่อนหน้า"
              className="p-1.5 rounded-lg hover:bg-white/15 text-slate-200 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(todayBangkok)}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                selectedDate === todayBangkok
                  ? "bg-orange-500 text-white shadow-sm"
                  : "text-slate-200 hover:bg-white/15"
              }`}
            >
              วันนี้
            </button>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              className="px-2 py-1 bg-slate-900/70 border border-white/15 rounded-lg text-xs font-semibold text-white outline-none focus:border-orange-400"
            />
            <button
              type="button"
              onClick={() => setSelectedDate(shiftIsoDate(selectedDate, 1))}
              title="วันถัดไป"
              className="p-1.5 rounded-lg hover:bg-white/15 text-slate-200 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white px-4 py-2.5 rounded-xl text-xs font-bold transition-all shadow-lg shadow-orange-500/20 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            จองห้องเพิ่ม
          </Link>
        </div>
      </div>

      {/* Summary Stat Pills */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <div className="fibo-glass-card fibo-stagger-1 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-slate-500 uppercase">ห้องที่แสดง</p>
            <p className="text-xl sm:text-2xl font-black text-slate-900 mt-0.5">
              {visibleRooms.length}
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center">
            <LayoutGrid className="w-4 h-4" />
          </div>
        </div>

        <div className="fibo-glass-card fibo-stagger-2 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-sky-600 uppercase">Google Calendar</p>
            <p className="text-xl sm:text-2xl font-black text-sky-700 mt-0.5">
              {gcalLoading ? "…" : gcalEvents.length}
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 border border-sky-200 flex items-center justify-center">
            <CalendarCheck className="w-4 h-4" />
          </div>
        </div>

        <div className="fibo-glass-card fibo-stagger-3 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-orange-600 uppercase">จองในระบบวันนี้</p>
            <p className="text-xl sm:text-2xl font-black text-orange-600 mt-0.5">
              {bookingsForDate.length}
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-orange-50 text-orange-600 border border-orange-200 flex items-center justify-center">
            <Calendar className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Floor Filter, View Mode Toggle & Legend */}
      <div className="fibo-fade-up fibo-stagger-2 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          {(["all", ...availableFloors] as const).map((fl) => (
            <button
              key={fl}
              type="button"
              onClick={() => setFloorFilter(fl)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                floorFilter === fl
                  ? "bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-sm"
                  : "bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100"
              }`}
            >
              {fl === "all" ? "ทุกชั้น" : `ชั้น ${fl}`}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3">
          {/* Status Legend */}
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-600" />
              Google Calendar
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
              อนุมัติแล้ว
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-orange-500" />
              รออนุมัติ
            </span>
          </div>

          {/* View Switch */}
          <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setViewMode("timeline")}
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === "timeline"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Timeline
            </button>
            <button
              type="button"
              onClick={() => setViewMode("agenda")}
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === "agenda"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <List className="w-3.5 h-3.5" />
              รายห้อง
            </button>
          </div>
        </div>
      </div>

      {/* Main View: Proportional Timeline OR Room Agenda Cards */}
      {viewMode === "timeline" ? (
        <div className="fibo-fade-up fibo-stagger-3 bg-white border border-slate-200 rounded-2xl shadow-sm overflow-x-auto">
          <div className="min-w-[960px]">
            {/* Timeline Header */}
            <div className="flex border-b border-slate-200 bg-slate-50/90 text-xs font-bold text-slate-600">
              <div className="w-[180px] shrink-0 p-3.5 border-r border-slate-200 flex items-center justify-between">
                <span>ห้อง / เวลา</span>
                {canBookOnSelectedDate && (
                  <span className="text-[10px] font-semibold text-orange-600 bg-orange-50 px-1.5 py-0.5 rounded-md">
                    คลิกช่องว่างจอง
                  </span>
                )}
              </div>
              <div className="flex-1 grid grid-cols-13 relative">
                {TIMELINE_HOURS.map((hr) => (
                  <div
                    key={hr}
                    className={`py-3 px-1 text-center border-r border-slate-100 last:border-r-0 transition-colors ${
                      selectedDate === todayBangkok && hr === currentHour
                        ? "bg-orange-50 text-orange-600 font-black"
                        : ""
                    }`}
                  >
                    {String(hr).padStart(2, "0")}:00
                  </div>
                ))}
              </div>
            </div>

            {/* Room Rows */}
            <div className="relative">
              {visibleRooms.map((room) => {
                const roomIdUpper = room.id.toUpperCase();
                const roomBookings = bookingsForDate.filter(
                  (b) => b.room.toUpperCase() === roomIdUpper
                );
                const roomGcalEvents = gcalEvents.filter((ev) =>
                  ev.roomIds.some((rid) => rid.toUpperCase() === roomIdUpper)
                );

                return (
                  <div
                    key={room.id}
                    className="flex border-b border-slate-100 last:border-b-0 hover:bg-slate-50/50 transition-colors group"
                  >
                    {/* Room Info Cell */}
                    <div className="w-[180px] shrink-0 p-3.5 border-r border-slate-200 flex flex-col justify-center bg-white">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-black text-slate-900 text-sm uppercase">
                          {room.name}
                        </span>
                        <span className="text-[10px] font-bold text-slate-400">
                          FL.{room.floor}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500 mt-0.5">
                        {room.capacity} คน • {room.type}
                      </span>
                    </div>

                    {/* Proportional Track */}
                    <div className="flex-1 relative min-h-[68px]">
                      {/* Clickable Background Hour Grid */}
                      <div className="absolute inset-0 grid grid-cols-13">
                        {TIMELINE_HOURS.map((hr) => (
                          <button
                            key={hr}
                            type="button"
                            disabled={!canBookOnSelectedDate}
                            onClick={() => handleQuickBookSlot(room.id, hr)}
                            title={
                              canBookOnSelectedDate
                                ? `คลิกเพื่อจองห้อง ${room.name} เวลา ${String(hr).padStart(2, "0")}:00 น.`
                                : "จองได้เฉพาะวันนี้หรือวันพรุ่งนี้"
                            }
                            className={`border-r border-slate-100 last:border-r-0 h-full flex items-center justify-center transition-colors ${
                              canBookOnSelectedDate
                                ? "hover:bg-orange-50/70 cursor-pointer group/cell"
                                : "cursor-default"
                            } ${
                              selectedDate === todayBangkok && hr === currentHour
                                ? "bg-orange-50/30"
                                : ""
                            }`}
                          >
                            {canBookOnSelectedDate && (
                              <span className="opacity-0 group-hover/cell:opacity-100 text-[10px] font-bold text-orange-600 transition-opacity">
                                + จอง
                              </span>
                            )}
                          </button>
                        ))}
                      </div>

                      {/* Google Calendar Continuous Bars */}
                      {roomGcalEvents.map((ev) => {
                        if (ev.endHour <= TIMELINE_START || ev.startHour >= TIMELINE_END)
                          return null;
                        const cStart = Math.max(TIMELINE_START, ev.startHour);
                        const cEnd = Math.min(TIMELINE_END, Math.max(cStart + 0.35, ev.endHour));
                        const leftPct = ((cStart - TIMELINE_START) / TIMELINE_SPAN) * 100;
                        const widthPct = ((cEnd - cStart) / TIMELINE_SPAN) * 100;

                        return (
                          <button
                            key={ev.id}
                            type="button"
                            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                            onClick={() =>
                              setSelectedEvent({
                                source: "gcal",
                                title: ev.title,
                                roomLabel: room.name,
                                calendarName: ev.calendarName,
                                date: selectedDate,
                                timeRange: ev.isAllDay
                                  ? "ตลอดทั้งวัน"
                                  : `${ev.startTimeStr} – ${ev.endTimeStr} น.`,
                                statusLabel: "Google Calendar (งดจองทับ)",
                                location: ev.location,
                              })
                            }
                            title={`${ev.title} (${ev.startTimeStr}-${ev.endTimeStr})`}
                            className="fibo-event-bar absolute top-1.5 bottom-1.5 z-10 px-2.5 py-1 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 text-white shadow-sm border border-sky-400/40 flex flex-col justify-center text-left overflow-hidden cursor-pointer"
                          >
                            <span className="text-[11px] font-bold truncate leading-tight">
                              {ev.title}
                            </span>
                            <span className="text-[10px] opacity-90 truncate">
                              {ev.isAllDay ? "ทั้งวัน" : `${ev.startTimeStr}–${ev.endTimeStr}`}
                            </span>
                          </button>
                        );
                      })}

                      {/* System Booking Continuous Bars */}
                      {roomBookings.map((b) => {
                        if (b.endHour <= TIMELINE_START || b.startHour >= TIMELINE_END)
                          return null;
                        const cStart = Math.max(TIMELINE_START, b.startHour);
                        const cEnd = Math.min(TIMELINE_END, Math.max(cStart + 0.35, b.endHour));
                        const leftPct = ((cStart - TIMELINE_START) / TIMELINE_SPAN) * 100;
                        const widthPct = ((cEnd - cStart) / TIMELINE_SPAN) * 100;

                        const isApproved = b.status === "approved" || b.status === "checked_in";

                        return (
                          <button
                            key={b.id}
                            type="button"
                            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                            onClick={() =>
                              setSelectedEvent({
                                source: "booking",
                                title: b.title,
                                roomLabel: room.name,
                                date: b.date,
                                timeRange: `${b.startTimeStr} – ${b.endTimeStr} น.`,
                                statusLabel: isApproved ? "อนุมัติแล้ว" : "รออนุมัติ",
                                people: b.people,
                                bookedBy: b.bookedBy,
                                requesterLevel: b.requesterLevel,
                                purposeType: b.purposeType,
                                courseName: b.courseName,
                                needAircon: b.needAircon,
                              })
                            }
                            title={`${b.title} (${b.startTimeStr}-${b.endTimeStr})`}
                            className={`fibo-event-bar absolute top-1.5 bottom-1.5 z-10 px-2.5 py-1 rounded-xl text-white shadow-sm flex flex-col justify-center text-left overflow-hidden cursor-pointer ${
                              isApproved
                                ? "bg-gradient-to-r from-emerald-500 to-teal-600 border border-emerald-300/40"
                                : "bg-gradient-to-r from-orange-500 to-amber-500 border border-orange-300/40"
                            }`}
                          >
                            <span className="text-[11px] font-bold truncate leading-tight">
                              {b.title}
                            </span>
                            <span className="text-[10px] opacity-90 truncate">
                              {b.startTimeStr}–{b.endTimeStr}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        /* Agenda / Room-by-Room Card View (Great on Mobile & Quick Reading) */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleRooms.map((room) => {
            const roomIdUpper = room.id.toUpperCase();
            const roomBookings = bookingsForDate.filter(
              (b) => b.room.toUpperCase() === roomIdUpper
            );
            const roomGcalEvents = gcalEvents.filter((ev) =>
              ev.roomIds.some((rid) => rid.toUpperCase() === roomIdUpper)
            );
            const totalItems = roomBookings.length + roomGcalEvents.length;

            return (
              <div
                key={room.id}
                className="fibo-glass-card rounded-2xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-black text-slate-900 text-base uppercase">
                        {room.name}
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        ชั้น {room.floor} • {room.capacity} คน • {room.type}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                        totalItems === 0
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-slate-100 text-slate-700 border border-slate-200"
                      }`}
                    >
                      {totalItems === 0 ? "ว่างทั้งวัน" : `${totalItems} กิจกรรม`}
                    </span>
                  </div>

                  {totalItems === 0 ? (
                    <div className="text-xs text-slate-400 bg-slate-50/80 border border-dashed border-slate-200 rounded-xl p-3 text-center">
                      ไม่มีคิวจองหรือตารางสอนในวันที่เลือก
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {roomGcalEvents.map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() =>
                            setSelectedEvent({
                              source: "gcal",
                              title: ev.title,
                              roomLabel: room.name,
                              calendarName: ev.calendarName,
                              date: selectedDate,
                              timeRange: ev.isAllDay
                                ? "ตลอดทั้งวัน"
                                : `${ev.startTimeStr} – ${ev.endTimeStr} น.`,
                              statusLabel: "Google Calendar (งดจองทับ)",
                              location: ev.location,
                            })
                          }
                          className="w-full text-left p-2.5 rounded-xl bg-sky-50 hover:bg-sky-100/80 border border-sky-200 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between text-[11px] font-bold text-sky-800">
                            <span>Google Calendar</span>
                            <span>
                              {ev.isAllDay ? "ทั้งวัน" : `${ev.startTimeStr}–${ev.endTimeStr}`}
                            </span>
                          </div>
                          <p className="text-xs font-semibold text-slate-800 mt-0.5 line-clamp-1">
                            {ev.title}
                          </p>
                        </button>
                      ))}

                      {roomBookings.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() =>
                            setSelectedEvent({
                              source: "booking",
                              title: b.title,
                              roomLabel: room.name,
                              date: b.date,
                              timeRange: `${b.startTimeStr} – ${b.endTimeStr} น.`,
                              statusLabel:
                                b.status === "approved" || b.status === "checked_in"
                                  ? "อนุมัติแล้ว"
                                  : "รออนุมัติ",
                              people: b.people,
                              bookedBy: b.bookedBy,
                              requesterLevel: b.requesterLevel,
                              purposeType: b.purposeType,
                              courseName: b.courseName,
                              needAircon: b.needAircon,
                            })
                          }
                          className={`w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer ${
                            b.status === "approved" || b.status === "checked_in"
                              ? "bg-emerald-50 hover:bg-emerald-100/80 border-emerald-200"
                              : "bg-orange-50 hover:bg-orange-100/80 border-orange-200"
                          }`}
                        >
                          <div
                            className={`flex items-center justify-between text-[11px] font-bold ${
                              b.status === "approved" || b.status === "checked_in"
                                ? "text-emerald-700"
                                : "text-orange-700"
                            }`}
                          >
                            <span>
                              {b.status === "approved" || b.status === "checked_in"
                                ? "อนุมัติแล้ว"
                                : "รออนุมัติ"}
                            </span>
                            <span>
                              {b.startTimeStr}–{b.endTimeStr}
                            </span>
                          </div>
                          <p className="text-xs font-semibold text-slate-800 mt-0.5 line-clamp-1">
                            {b.title}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {canBookOnSelectedDate && (
                  <Link
                    href={`/?bookRoom=${encodeURIComponent(room.id)}&date=${encodeURIComponent(
                      selectedDate
                    )}`}
                    className="w-full py-2 rounded-xl bg-slate-900 hover:bg-orange-600 text-white text-xs font-bold text-center transition-colors"
                  >
                    + จองห้อง {room.name}
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Tabbed Detail Lists (Google Calendar / Today's Bookings / All Active Bookings) */}
      <div className="fibo-fade-up fibo-stagger-4 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("gcal")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === "gcal"
                  ? "bg-sky-600 text-white shadow-sm"
                  : "bg-slate-50 text-slate-600 hover:bg-slate-100"
              }`}
            >
              <CalendarCheck className="w-3.5 h-3.5" />
              Google Calendar ({gcalEvents.length})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("date_bookings")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === "date_bookings"
                  ? "bg-orange-500 text-white shadow-sm"
                  : "bg-slate-50 text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              การจองวันที่เลือก ({bookingsForDate.length})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("all_bookings")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === "all_bookings"
                  ? "bg-slate-900 text-white shadow-sm"
                  : "bg-slate-50 text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              คิวจองทั้งหมดในระบบ ({bookings.length})
            </button>
          </div>

          <span className="text-[11px] text-slate-400">
            คลิกที่การ์ดเพื่อดูรายละเอียดเพิ่มเติม
          </span>
        </div>

        {/* Tab 1: Google Calendar */}
        {activeTab === "gcal" && (
          <>
            {gcalConfigured === false ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-sky-50 border border-sky-200 rounded-xl p-4 text-xs text-sky-900">
                <div>
                  ยังไม่ได้เชื่อมต่อ Google Calendar Token (สำหรับดึงตารางห้อง FIBO อัตโนมัติ)
                </div>
                <Link
                  href="/api/google/auth"
                  className="inline-flex items-center justify-center px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg font-semibold transition-colors shrink-0"
                >
                  เชื่อมต่อ Google Calendar
                </Link>
              </div>
            ) : gcalLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-24 rounded-xl fibo-shimmer border border-slate-200"
                  />
                ))}
              </div>
            ) : gcalEvents.length === 0 ? (
              <div className="text-center py-6 text-slate-400 text-sm">
                ไม่มีกิจกรรมใน Google Calendar สำหรับวันที่ {selectedDate}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {gcalEvents.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() =>
                      setSelectedEvent({
                        source: "gcal",
                        title: ev.title,
                        roomLabel:
                          ev.roomIds.length > 0 ? ev.roomIds.join(", ") : ev.calendarName,
                        calendarName: ev.calendarName,
                        date: selectedDate,
                        timeRange: ev.isAllDay
                          ? "ตลอดทั้งวัน"
                          : `${ev.startTimeStr} – ${ev.endTimeStr} น.`,
                        statusLabel: "Google Calendar (งดจองทับ)",
                        location: ev.location,
                      })
                    }
                    className="fibo-glass-card text-left border border-sky-200/80 rounded-xl p-3.5 flex flex-col justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sky-900 text-xs truncate">
                        {ev.calendarName}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-sky-100 text-sky-700 border border-sky-200 shrink-0">
                        Google Calendar
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-800 line-clamp-2">
                      {ev.title}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1.5 border-t border-sky-100">
                      <span className="font-semibold text-sky-700">
                        {ev.roomIds.length > 0 ? ev.roomIds.join(", ") : "ทั่วไป"}
                      </span>
                      <span>
                        ⏰ {ev.isAllDay ? "ตลอดวัน" : `${ev.startTimeStr} – ${ev.endTimeStr} น.`}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {/* Tab 2 & 3: Bookings */}
        {(activeTab === "date_bookings" || activeTab === "all_bookings") && (() => {
          const list = activeTab === "date_bookings" ? bookingsForDate : bookings;
          if (list.length === 0) {
            return (
              <div className="text-center py-6 text-slate-400 text-sm">
                {activeTab === "date_bookings"
                  ? `ยังไม่มีรายการจองในระบบสำหรับวันที่ ${selectedDate}`
                  : "ยังไม่มีรายการจองในระบบ"}
              </div>
            );
          }

          return (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {list.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() =>
                    setSelectedEvent({
                      source: "booking",
                      title: b.title,
                      roomLabel: b.room,
                      date: b.date,
                      timeRange: `${b.startTimeStr} – ${b.endTimeStr} น.`,
                      statusLabel:
                        b.status === "approved" || b.status === "checked_in"
                          ? "อนุมัติแล้ว"
                          : "รออนุมัติ",
                      people: b.people,
                      bookedBy: b.bookedBy,
                      requesterLevel: b.requesterLevel,
                      purposeType: b.purposeType,
                      courseName: b.courseName,
                      needAircon: b.needAircon,
                    })
                  }
                  className="fibo-glass-card text-left border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between gap-2 cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-black text-slate-900 text-sm uppercase">
                      {b.room}
                    </span>
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${
                        b.status === "approved" || b.status === "checked_in"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-amber-50 text-amber-700 border border-amber-200"
                      }`}
                    >
                      {b.status === "approved" || b.status === "checked_in"
                        ? "อนุมัติแล้ว"
                        : "รออนุมัติ"}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-slate-700 line-clamp-2">
                    {b.title}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1.5 border-t border-slate-100">
                    <span>📅 {b.date}</span>
                    <span>
                      ⏰ {b.startTimeStr} – {b.endTimeStr} น.
                    </span>
                  </div>
                </button>
              ))}
            </div>
          );
        })()}
      </div>

      {/* Event Detail Modal */}
      {selectedEvent && (
        <div
          onClick={() => setSelectedEvent(null)}
          className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <span
                  className={`inline-block text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full ${
                    selectedEvent.source === "gcal"
                      ? "bg-sky-100 text-sky-700"
                      : "bg-orange-100 text-orange-700"
                  }`}
                >
                  {selectedEvent.statusLabel}
                </span>
                <h3 className="text-lg font-black text-slate-900 leading-snug">
                  {selectedEvent.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5 text-xs text-slate-700">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">ห้อง / ปฏิทิน</span>
                <span className="font-bold text-slate-900">
                  {selectedEvent.calendarName || selectedEvent.roomLabel}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">วันที่</span>
                <span className="font-bold text-slate-900">
                  {formatThaiDateLabel(selectedEvent.date)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">ช่วงเวลา</span>
                <span className="font-bold text-slate-900">{selectedEvent.timeRange}</span>
              </div>
              {selectedEvent.location && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 font-medium inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" /> สถานที่
                  </span>
                  <span className="font-semibold text-slate-800 text-right">
                    {selectedEvent.location}
                  </span>
                </div>
              )}
              {selectedEvent.people && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-medium inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" /> จำนวนคน
                  </span>
                  <span className="font-bold text-slate-900">{selectedEvent.people} คน</span>
                </div>
              )}
              {selectedEvent.bookedBy && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-medium">ผู้จอง</span>
                  <span className="font-bold text-slate-900">
                    {selectedEvent.bookedBy}
                    {selectedEvent.requesterLevel
                      ? ` (${
                          REQUESTER_LEVEL_SHORT[
                            (selectedEvent.requesterLevel as RequesterLevel) || "bachelor"
                          ] || selectedEvent.requesterLevel
                        })`
                      : ""}
                  </span>
                </div>
              )}
              {selectedEvent.purposeType && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-medium">ประเภท / รายวิชา</span>
                  <span className="font-bold text-slate-900 text-right">
                    {PURPOSE_TYPE_LABELS[(selectedEvent.purposeType as PurposeType) || "other"] ||
                      ""}
                    {selectedEvent.courseName ? ` • ${selectedEvent.courseName}` : ""}
                  </span>
                </div>
              )}
              {selectedEvent.source === "booking" && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-medium">เครื่องปรับอากาศ</span>
                  <span className="font-bold text-slate-900">
                    {selectedEvent.needAircon ? "ขอใช้แอร์" : "ไม่ใช้แอร์"}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <Link
                href="/"
                className="flex-1 py-2.5 rounded-xl bg-slate-900 hover:bg-orange-600 text-white text-xs font-bold text-center transition-colors inline-flex items-center justify-center gap-1.5"
              >
                ไปหน้าจองห้อง <ExternalLink className="w-3.5 h-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                ปิด
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
