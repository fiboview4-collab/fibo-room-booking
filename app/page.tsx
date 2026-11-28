"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ROOMS_DATA as INITIAL_ROOMS, Room } from "./data";
import {
  ACTIVE_BOOKING_STATUSES,
  BatchBookingPayload,
  BookingSlotInput,
  PURPOSE_TYPE_LABELS,
  PurposeType,
  REQUESTER_LEVEL_LABELS,
  RecurrenceType,
  RequesterLevel,
  autoReleaseExpiredBookings,
  computeSlotTimestamps,
  createBookingBatch,
  formatBatchDurationSummary,
  generateRecurrenceDates,
  getBangkokDateStr,
  isActiveBookingStatus,
} from "@/lib/booking";
import type { GoogleCalendarEventItem } from "@/lib/google-calendar";
import { supabase } from "@/lib/supabase";
import {
  Building2,
  Search,
  Calendar,
  Users,
  Zap,
  Layers,
  Clock,
  X,
  Plus,
  LogOut,
  Bot,
  Sparkles,
  Cpu,
  ArrowRight,
  Pencil,
  Trash2,
  Phone,
  Wind,
  AlertTriangle,
  CheckCircle2,
  Repeat,
  ArrowRightLeft,
  ClipboardCheck,
} from "lucide-react";

interface SlotOverride {
  roomId?: string;
  startTime?: string;
  endTime?: string;
  skipped?: boolean;
  movedNote?: string;
}

const WEEKDAY_OPTIONS = [
  { value: 1, label: "จ." },
  { value: 2, label: "อ." },
  { value: 3, label: "พ." },
  { value: 4, label: "พฤ." },
  { value: 5, label: "ศ." },
  { value: 6, label: "ส." },
  { value: 0, label: "อา." },
];

const TIME_SELECT_OPTIONS = Array.from({ length: 48 }, (_, i) => {
  const hh = String(Math.floor(i / 2)).padStart(2, "0");
  const mm = i % 2 === 0 ? "00" : "30";
  return `${hh}:${mm}`;
});

function formatThaiShortDate(dateStr: string): string {
  if (!dateStr) return "-";
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("th-TH", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "2-digit",
  });
}

export default function Home() {
  const router = useRouter();
  const todayStr = getBangkokDateStr(0);
  const maxAdvanceDateStr = getBangkokDateStr(180);

  const [rooms, setRooms] = useState<Room[]>(INITIAL_ROOMS);
  const [allBookings, setAllBookings] = useState<any[]>([]);
  const [myBookings, setMyBookings] = useState<any[]>([]);
  const [selectedFloor, setSelectedFloor] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [currentTime, setCurrentTime] = useState<string>("");

  const [userEmail, setUserEmail] = useState<string>("");
  const [userName, setUserName] = useState<string>("");
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);

  const [todayGcalEvents, setTodayGcalEvents] = useState<GoogleCalendarEventItem[]>([]);
  const deepLinkHandledRef = useRef<boolean>(false);

  // Booking Modal State
  const [modalRoom, setModalRoom] = useState<Room | null>(null);
  const [requesterLevel, setRequesterLevel] = useState<RequesterLevel>("bachelor");
  const [purposeType, setPurposeType] = useState<PurposeType>("course");
  const [courseName, setCourseName] = useState<string>("");
  const [formTitle, setFormTitle] = useState<string>("");
  const [contactPhone, setContactPhone] = useState<string>("");
  const [needAircon, setNeedAircon] = useState<boolean>(true);
  const [formPeople, setFormPeople] = useState<number>(4);

  const [recurrenceType, setRecurrenceType] = useState<RecurrenceType>("single");
  const [formDate, setFormDate] = useState<string>(todayStr);
  const [formEndDate, setFormEndDate] = useState<string>(getBangkokDateStr(28));
  const [selectedWeekdays, setSelectedWeekdays] = useState<number[]>([1]);
  const [formStart, setFormStart] = useState<string>("09:00");
  const [formEnd, setFormEnd] = useState<string>("12:00");
  const [activeTimePicker, setActiveTimePicker] = useState<"start" | "end">("start");

  const [slotOverrides, setSlotOverrides] = useState<Record<string, SlotOverride>>({});
  const [gcalRangeEvents, setGcalRangeEvents] = useState<GoogleCalendarEventItem[]>([]);
  const [gcalRangeLoading, setGcalRangeLoading] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string>("");

  // Smart Match Modal
  const [showSmartMatchModal, setShowSmartMatchModal] = useState<boolean>(false);
  const [smartPeopleGroup, setSmartPeopleGroup] = useState<number>(4);

  // Add Room Modal (Admin)
  const [showAddRoomModal, setShowAddRoomModal] = useState<boolean>(false);
  const [newRoomId, setNewRoomId] = useState<string>("");
  const [newRoomFloor, setNewRoomFloor] = useState<number>(2);
  const [newRoomCapacity, setNewRoomCapacity] = useState<number>(20);
  const [newRoomType, setNewRoomType] = useState<string>("Lecture Room");
  const [isCreatingRoom, setIsCreatingRoom] = useState<boolean>(false);

  // Edit Room Modal (Admin)
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [editRoomId, setEditRoomId] = useState<string>("");
  const [editRoomFloor, setEditRoomFloor] = useState<number>(2);
  const [editRoomCapacity, setEditRoomCapacity] = useState<number>(10);
  const [editRoomType, setEditRoomType] = useState<string>("Meeting Room");
  const [isUpdatingRoom, setIsUpdatingRoom] = useState<boolean>(false);
  const [isDeletingRoom, setIsDeletingRoom] = useState<boolean>(false);

  const fetchSystemData = async () => {
    try {
      await autoReleaseExpiredBookings();

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.user) {
        router.replace("/login");
        return;
      }

      const email = session.user.email || "";
      const fullName =
        session.user.user_metadata?.full_name ||
        email.split("@")[0] ||
        "ผู้ใช้งาน";

      setUserEmail(email);
      setUserName(fullName);

      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", session.user.id)
        .single();

      const adminCheck =
        email === "admin@fibo.kmutt.ac.th" ||
        profile?.role === "admin" ||
        session.user.user_metadata?.role === "admin";
      setIsAdmin(adminCheck);

      const { data: roomsData } = await supabase
        .from("rooms")
        .select("*")
        .order("id", { ascending: true });

      if (roomsData && roomsData.length > 0) {
        const cleanRooms = roomsData
          .filter(
            (r: any) =>
              !String(r.id).startsWith("SB-") &&
              !String(r.id).startsWith("FIBO-")
          )
          .map((r: any) => ({
            id: r.id,
            floor: Number(r.floor) || 2,
            capacity: Number(r.capacity) || 10,
            type: r.type || "Meeting Room",
            status: r.status || "available",
            nextAvailable: r.next_available || "Now",
          }));
        setRooms(cleanRooms);
      }

      const { data: allBookingsData } = await supabase
        .from("bookings")
        .select("*")
        .not("status", "in", '("cancelled","rejected")')
        .order("start_time", { ascending: true });

      if (allBookingsData) {
        setAllBookings(allBookingsData);
      }

      const { data: myBookingsData } = await supabase
        .from("bookings")
        .select("*")
        .eq("email", email)
        .order("start_time", { ascending: false });

      if (myBookingsData) {
        setMyBookings(myBookingsData);
      }
    } catch (err) {
      console.error("Fetch data error:", err);
    } finally {
      setIsAuthChecking(false);
    }
  };

  useEffect(() => {
    fetchSystemData();

    fetch(`/api/calendar?date=${encodeURIComponent(todayStr)}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data.events)) {
          setTodayGcalEvents(data.events);
        }
      })
      .catch(() => {});

    const timer = setInterval(() => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString("th-TH", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        })
      );
    }, 1000);

    const channel = supabase
      .channel("home-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "bookings" },
        () => fetchSystemData()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "rooms" },
        () => fetchSystemData()
      )
      .subscribe();

    return () => {
      clearInterval(timer);
      supabase.removeChannel(channel);
    };
  }, []);

  const getRoomRealtimeStatus = (roomId: string): "available" | "pending" | "in_use" => {
    const nowMs = Date.now();

    const approvedNow = allBookings.find((b) => {
      if (b.room_id !== roomId) return false;
      if (b.status !== "approved" && b.status !== "checked_in") return false;
      const startMs = new Date(b.start_time).getTime();
      const endMs = new Date(b.end_time).getTime();
      if (isNaN(startMs) || isNaN(endMs)) return false;
      return nowMs >= startMs && nowMs < endMs;
    });
    if (approvedNow) return "in_use";

    const pendingNow = allBookings.find((b) => {
      if (b.room_id !== roomId || b.status !== "pending") return false;
      const startMs = new Date(b.start_time).getTime();
      const endMs = new Date(b.end_time).getTime();
      if (isNaN(startMs) || isNaN(endMs)) return false;
      return nowMs >= startMs && nowMs < endMs;
    });
    if (pendingNow) return "pending";

    return "available";
  };

  const totalRoomsCount = rooms.length;
  const inUseCount = rooms.filter((r) => getRoomRealtimeStatus(r.id) === "in_use").length;
  const pendingNowCount = rooms.filter((r) => getRoomRealtimeStatus(r.id) === "pending").length;
  const availableCount = totalRoomsCount - inUseCount - pendingNowCount;

  // Overall pending batches count for admin badge
  const adminPendingBatchCount = useMemo(() => {
    const pendingRows = allBookings.filter((b) => b.status === "pending");
    return new Set(pendingRows.map((b) => b.batch_id || b.id)).size;
  }, [allBookings]);

  // User request counters
  const myPendingCount = myBookings.filter((b) => b.status === "pending").length;
  const myApprovedCount = myBookings.filter(
    (b) =>
      (b.status === "approved" || b.status === "checked_in") &&
      (isNaN(new Date(b.end_time).getTime()) ||
        new Date(b.end_time).getTime() > Date.now())
  ).length;
  const myRejectedCount = myBookings.filter((b) => b.status === "rejected").length;

  const myActiveBookings = myBookings.filter((b) => {
    if (!isActiveBookingStatus(b.status)) return false;
    const endMs = new Date(b.end_time).getTime();
    return isNaN(endMs) ? true : endMs > Date.now();
  });

  const handleOpenModal = (room: Room, presetDate?: string, presetStart?: string) => {
    setModalRoom(room);
    setActiveTimePicker("start");
    setSubmitError("");
    setFormTitle("");
    setCourseName("");
    setSlotOverrides({});
    setRecurrenceType("single");
    const targetDate = presetDate && presetDate >= todayStr ? presetDate : todayStr;
    setFormDate(targetDate);
    setFormEndDate(getBangkokDateStr(28));
    setFormPeople(Math.min(4, room.capacity));

    // Set default weekday matching targetDate for convenience
    const [y, m, d] = targetDate.split("-").map(Number);
    const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    setSelectedWeekdays([wd]);

    if (presetStart && /^\d{2}:\d{2}$/.test(presetStart)) {
      setFormStart(presetStart);
      const [h, min] = presetStart.split(":").map(Number);
      const endH = String((h + 2) % 24).padStart(2, "0");
      setFormEnd(`${endH}:${String(min).padStart(2, "0")}`);
    } else if (targetDate === todayStr) {
      const now = new Date();
      const nextHalf = now.getMinutes() < 30 ? 30 : 0;
      const startHour = nextHalf === 0 ? (now.getHours() + 1) % 24 : now.getHours();
      const sh = String(startHour).padStart(2, "0");
      const sm = String(nextHalf).padStart(2, "0");
      setFormStart(`${sh}:${sm}`);
      const eh = String((startHour + 2) % 24).padStart(2, "0");
      setFormEnd(`${eh}:${sm}`);
    } else {
      setFormStart("09:00");
      setFormEnd("12:00");
    }
  };

  useEffect(() => {
    if (isAuthChecking || deepLinkHandledRef.current || rooms.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const bookRoomParam = params.get("bookRoom");
    if (!bookRoomParam) return;

    const matched = rooms.find(
      (r) => r.id.toUpperCase() === bookRoomParam.toUpperCase()
    );
    if (!matched) return;

    deepLinkHandledRef.current = true;
    const dateParam = params.get("date") || undefined;
    const startParam = params.get("start") || undefined;
    handleOpenModal(matched, dateParam, startParam);

    window.history.replaceState({}, "", "/");
  }, [isAuthChecking, rooms]);

  // Generate dates from recurrence selection
  const generatedRecurrence = useMemo(() => {
    if (!modalRoom) return { dates: [], truncated: false };
    return generateRecurrenceDates(
      recurrenceType,
      formDate,
      recurrenceType === "single" ? formDate : formEndDate,
      selectedWeekdays,
      60
    );
  }, [modalRoom, recurrenceType, formDate, formEndDate, selectedWeekdays]);

  const gcalRangeBounds = useMemo(() => {
    if (generatedRecurrence.dates.length === 0) {
      return { start: formDate, end: formDate };
    }
    return {
      start: generatedRecurrence.dates[0],
      end: generatedRecurrence.dates[generatedRecurrence.dates.length - 1],
    };
  }, [generatedRecurrence.dates, formDate]);

  useEffect(() => {
    if (!modalRoom || !gcalRangeBounds.start || !gcalRangeBounds.end) {
      setGcalRangeEvents([]);
      return;
    }
    let cancelled = false;
    setGcalRangeLoading(true);
    fetch(
      `/api/calendar?startDate=${encodeURIComponent(
        gcalRangeBounds.start
      )}&endDate=${encodeURIComponent(gcalRangeBounds.end)}`,
      { cache: "no-store" }
    )
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) {
          setGcalRangeEvents(Array.isArray(data.events) ? data.events : []);
        }
      })
      .catch(() => {
        if (!cancelled) setGcalRangeEvents([]);
      })
      .finally(() => {
        if (!cancelled) setGcalRangeLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [modalRoom, gcalRangeBounds.start, gcalRangeBounds.end]);

  // Helper to evaluate conflict for any room/date/time
  const getRoomSlotConflict = (
    roomId: string,
    dateStr: string,
    startHHmm: string,
    endHHmm: string
  ): string | null => {
    const { startObj, endObj, durationHours } = computeSlotTimestamps(
      dateStr,
      startHHmm,
      endHHmm
    );
    const startMs = startObj.getTime();
    const endMs = endObj.getTime();

    if (isNaN(startMs) || isNaN(endMs) || durationHours <= 0) {
      return "ช่วงเวลาไม่ถูกต้อง";
    }

    if (startMs < Date.now() - 5 * 60 * 1000) {
      return "เลยเวลาเริ่มต้นของวันนี้แล้ว";
    }

    // 1. User self-overlap across any room
    const userOverlap = allBookings.find((b) => {
      if (!isActiveBookingStatus(b.status)) return false;
      if (b.email !== userEmail) return false;
      const bStart = new Date(b.start_time).getTime();
      const bEnd = new Date(b.end_time).getTime();
      if (isNaN(bStart) || isNaN(bEnd)) return false;
      return startMs < bEnd && endMs > bStart;
    });
    if (userOverlap) {
      return `คุณจองห้อง ${userOverlap.room_id} เวลาเดียวกันไว้แล้ว`;
    }

    // 2. Room active booking overlap (pending or approved)
    const roomOverlap = allBookings.find((b) => {
      if (!isActiveBookingStatus(b.status)) return false;
      if (b.room_id !== roomId) return false;
      const bStart = new Date(b.start_time).getTime();
      const bEnd = new Date(b.end_time).getTime();
      if (isNaN(bStart) || isNaN(bEnd)) return false;
      return startMs < bEnd && endMs > bStart;
    });
    if (roomOverlap) {
      const label = roomOverlap.status === "pending" ? "รออนุมัติ" : "อนุมัติแล้ว";
      return `ชนคิวจองในระบบ (${roomOverlap.title} · ${label})`;
    }

    // 3. Google Calendar event overlap
    const roomUpper = roomId.toUpperCase();
    const gcalOverlap = gcalRangeEvents.find((ev) => {
      const matchesRoom = ev.roomIds?.some(
        (rid) => rid.toUpperCase() === roomUpper
      );
      if (!matchesRoom) return false;
      const evStart = new Date(ev.startTime).getTime();
      const evEnd = new Date(ev.endTime).getTime();
      if (isNaN(evStart) || isNaN(evEnd)) return false;
      return startMs < evEnd && endMs > evStart;
    });
    if (gcalOverlap) {
      const timeLabel = gcalOverlap.isAllDay
        ? "ตลอดทั้งวัน"
        : `${gcalOverlap.startTimeStr}–${gcalOverlap.endTimeStr}`;
      return `ชนตาราง Google Calendar (${gcalOverlap.title} ${timeLabel})`;
    }

    return null;
  };

  // Build resolved preview rows for all generated dates
  const slotPreviews = useMemo(() => {
    if (!modalRoom) return [];

    return generatedRecurrence.dates.map((dateStr) => {
      const override = slotOverrides[dateStr] || {};
      const effectiveRoomId = override.roomId || modalRoom.id;
      const effectiveStart = override.startTime || formStart;
      const effectiveEnd = override.endTime || formEnd;
      const skipped = Boolean(override.skipped);

      const { durationHours } = computeSlotTimestamps(
        dateStr,
        effectiveStart,
        effectiveEnd
      );

      const originalConflict = getRoomSlotConflict(
        modalRoom.id,
        dateStr,
        formStart,
        formEnd
      );
      const effectiveConflict = skipped
        ? null
        : getRoomSlotConflict(effectiveRoomId, dateStr, effectiveStart, effectiveEnd);

      const freeAlternateRooms = originalConflict
        ? rooms.filter(
            (r) =>
              r.id !== modalRoom.id &&
              getRoomSlotConflict(r.id, dateStr, effectiveStart, effectiveEnd) === null
          )
        : [];

      const isMoved =
        !skipped &&
        (effectiveRoomId !== modalRoom.id ||
          effectiveStart !== formStart ||
          effectiveEnd !== formEnd);

      return {
        date: dateStr,
        originalRoomId: modalRoom.id,
        roomId: effectiveRoomId,
        startTime: effectiveStart,
        endTime: effectiveEnd,
        durationHours,
        skipped,
        isMoved,
        movedNote: override.movedNote,
        originalConflict,
        conflict: effectiveConflict,
        freeAlternateRooms,
      };
    });
  }, [
    modalRoom,
    generatedRecurrence.dates,
    slotOverrides,
    formStart,
    formEnd,
    allBookings,
    gcalRangeEvents,
    rooms,
    userEmail,
  ]);

  const activePreviewSlots = slotPreviews.filter((s) => !s.skipped);
  const unresolvedConflictCount = activePreviewSlots.filter((s) => Boolean(s.conflict)).length;
  const movedPreviewSlots = activePreviewSlots.filter((s) => s.isMoved);
  const skippedCount = slotPreviews.filter((s) => s.skipped).length;

  const batchSummary = useMemo(
    () =>
      formatBatchDurationSummary(
        activePreviewSlots.map((s) => ({
          date: s.date,
          durationHours: s.durationHours,
        }))
      ),
    [activePreviewSlots]
  );

  const toggleWeekday = (wd: number) => {
    setSelectedWeekdays((prev) =>
      prev.includes(wd)
        ? prev.length > 1
          ? prev.filter((x) => x !== wd)
          : prev
        : [...prev, wd]
    );
  };

  const updateSlotOverride = (dateStr: string, patch: Partial<SlotOverride>) => {
    setSlotOverrides((prev) => ({
      ...prev,
      [dateStr]: {
        ...(prev[dateStr] || {}),
        ...patch,
      },
    }));
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalRoom) return;
    setSubmitError("");

    if (!contactPhone.trim()) {
      setSubmitError("กรุณากรอกเบอร์ติดต่อ");
      return;
    }

    if (purposeType === "course" && !courseName.trim()) {
      setSubmitError("กรุณากรอกรหัสหรือชื่อรายวิชาที่จะขอใช้ห้อง");
      return;
    }

    if (!formTitle.trim() && !courseName.trim()) {
      setSubmitError("กรุณากรอกหัวข้อการใช้งานห้อง");
      return;
    }

    if (activePreviewSlots.length === 0) {
      setSubmitError("กรุณาเลือกอย่างน้อย 1 วันในการจอง");
      return;
    }

    if (unresolvedConflictCount > 0) {
      setSubmitError(
        `ยังมีวันที่ชนตารางอยู่ ${unresolvedConflictCount} วัน กรุณาเลือกย้ายห้อง เปลี่ยนเวลา หรือข้ามวันที่ชนก่อนส่งคำขอ`
      );
      return;
    }

    const slotsToSubmit: BookingSlotInput[] = activePreviewSlots.map((s) => {
      const movedReasonParts: string[] = [];
      if (s.roomId !== s.originalRoomId) {
        movedReasonParts.push(`ย้ายจาก ${s.originalRoomId} → ${s.roomId}`);
      }
      if (s.startTime !== formStart || s.endTime !== formEnd) {
        movedReasonParts.push(`ปรับเวลาเป็น ${s.startTime}–${s.endTime}`);
      }
      if (s.originalConflict) {
        movedReasonParts.push(`(${s.originalConflict})`);
      }

      return {
        date: s.date,
        roomId: s.roomId,
        startTime: s.startTime,
        endTime: s.endTime,
        originalRoomId: s.roomId !== s.originalRoomId ? s.originalRoomId : undefined,
        movedNote: movedReasonParts.length > 0 ? movedReasonParts.join(" ") : undefined,
      };
    });

    const payload: BatchBookingPayload = {
      title: formTitle.trim() || courseName.trim(),
      requesterLevel,
      purposeType,
      courseName: courseName.trim() || undefined,
      contactPhone: contactPhone.trim(),
      needAircon,
      attendees: formPeople,
      recurrenceType,
      slots: slotsToSubmit,
    };

    setIsSubmitting(true);
    try {
      const result = await createBookingBatch(payload);
      setModalRoom(null);
      router.push(`/booking-confirmed?batchId=${encodeURIComponent(result.batchId)}`);
    } catch (err: any) {
      setSubmitError(err.message || "เกิดข้อผิดพลาดในการส่งคำขอจอง");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenEditModal = (room: Room) => {
    setEditingRoom(room);
    setEditRoomId(room.id);
    setEditRoomFloor(Number(room.floor) || 2);
    setEditRoomCapacity(Number(room.capacity) || 10);
    setEditRoomType(room.type || "Meeting Room");
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = newRoomId.trim().toUpperCase();
    if (!cleanId) return;

    setIsCreatingRoom(true);
    try {
      const { error } = await supabase.from("rooms").insert([
        {
          id: cleanId,
          floor: Number(newRoomFloor),
          capacity: Number(newRoomCapacity),
          type: newRoomType,
          status: "available",
          next_available: "Now",
        },
      ]);

      if (error) throw error;

      setShowAddRoomModal(false);
      setNewRoomId("");
      fetchSystemData();
      alert(`เพิ่มห้อง ${cleanId} สำเร็จเรียบร้อย!`);
    } catch (err: any) {
      alert("ไม่สามารถสร้างห้องได้: " + err.message);
    } finally {
      setIsCreatingRoom(false);
    }
  };

  const handleUpdateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRoom) return;
    const cleanId = editRoomId.trim().toUpperCase();
    if (!cleanId) {
      alert("กรุณากรอกรหัส/ชื่อห้อง");
      return;
    }

    setIsUpdatingRoom(true);
    try {
      const isIdChanged = cleanId !== editingRoom.id;

      if (isIdChanged) {
        const { error: roomError } = await supabase
          .from("rooms")
          .update({
            id: cleanId,
            floor: Number(editRoomFloor),
            capacity: Number(editRoomCapacity),
            type: editRoomType,
          })
          .eq("id", editingRoom.id);

        if (roomError) throw roomError;

        await supabase
          .from("bookings")
          .update({ room_id: cleanId })
          .eq("room_id", editingRoom.id);
      } else {
        const { error: roomError } = await supabase
          .from("rooms")
          .update({
            floor: Number(editRoomFloor),
            capacity: Number(editRoomCapacity),
            type: editRoomType,
          })
          .eq("id", editingRoom.id);

        if (roomError) throw roomError;
      }

      setEditingRoom(null);
      fetchSystemData();
      alert("บันทึกการแก้ไขข้อมูลห้องสำเร็จเรียบร้อย!");
    } catch (err: any) {
      alert("ไม่สามารถแก้ไขข้อมูลห้องได้: " + (err.message || "เกิดข้อผิดพลาดในการเชื่อมต่อ"));
    } finally {
      setIsUpdatingRoom(false);
    }
  };

  const handleDeleteRoom = async () => {
    if (!editingRoom) return;

    const confirmed = confirm(
      `⚠️ คำเตือนการลบห้อง:\nคุณต้องการลบห้อง "${editingRoom.id}" ใช่หรือไม่?\n\nการลบนี้จะทำการลบประวัติและรายการจองทั้งหมดที่เกี่ยวข้องกับห้องนี้ทิ้งอย่างถาวร!`
    );
    if (!confirmed) return;

    setIsDeletingRoom(true);
    try {
      const { error: bookingDeleteError } = await supabase
        .from("bookings")
        .delete()
        .eq("room_id", editingRoom.id);

      if (bookingDeleteError) {
        console.warn("Booking delete notice:", bookingDeleteError);
      }

      const { error: roomDeleteError } = await supabase
        .from("rooms")
        .delete()
        .eq("id", editingRoom.id);

      if (roomDeleteError) throw roomDeleteError;

      setEditingRoom(null);
      fetchSystemData();
      alert(`ลบห้อง "${editingRoom.id}" และรายการจองทั้งหมดสำเร็จเรียบร้อย!`);
    } catch (err: any) {
      alert("ไม่สามารถลบห้องได้: " + (err.message || "เกิดข้อผิดพลาดในการเชื่อมต่อฐานข้อมูล"));
    } finally {
      setIsDeletingRoom(false);
    }
  };

  const getSmartRecommendedRoom = () => {
    const availableRooms = rooms.filter((r) => getRoomRealtimeStatus(r.id) === "available");
    if (availableRooms.length === 0) return null;

    const fittingRooms = availableRooms.filter((r) => r.capacity >= smartPeopleGroup);
    if (fittingRooms.length > 0) {
      return fittingRooms.sort((a, b) => a.capacity - b.capacity)[0];
    }
    return availableRooms[0];
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  };

  const formatTimeShort = (isoStr: string) => {
    if (!isoStr) return "--:--";
    if (isoStr.includes("T")) {
      return new Date(isoStr).toLocaleTimeString("th-TH", {
        timeZone: "Asia/Bangkok",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
    }
    return isoStr;
  };

  const visibleRooms = rooms.filter((r) => {
    const matchFloor =
      selectedFloor === "All" || r.floor === Number(selectedFloor);
    const matchSearch =
      r.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.type.toLowerCase().includes(searchQuery.toLowerCase());
    return matchFloor && matchSearch;
  });

  const renderBadge = (status: "available" | "pending" | "in_use") => {
    if (status === "available") {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
          Available
        </span>
      );
    }
    if (status === "pending") {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
          <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
          Pending Approval
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
        <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse"></span>
        In Use
      </span>
    );
  };

  if (isAuthChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center text-xs font-bold text-slate-500">
        <div className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-white border border-slate-200 shadow-sm">
          <Bot className="w-4 h-4 text-orange-500 animate-spin" />
          กำลังเชื่อมต่อระบบฐานข้อมูล FIBO...
        </div>
      </div>
    );
  }

  const smartRoom = getSmartRecommendedRoom();

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-screen font-sans text-slate-900">
      {/* Top Navbar */}
      <header className="fibo-glass-nav px-4 sm:px-6 py-2.5 sm:py-3.5 sticky top-0 z-20 transition-all">
        {/* Mobile Only Bar */}
        <div className="flex items-center justify-between gap-2 lg:hidden pb-2 mb-2 border-b border-slate-200/60">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-slate-900 border border-white/20 p-1 flex items-center justify-center shrink-0">
              <img src="/logo.svg" alt="FIBO" className="w-full h-full object-contain" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-black text-slate-800 truncate flex items-center gap-1">
                {userName}
                {isAdmin && (
                  <span className="text-[9px] bg-orange-600 text-white font-bold px-1.5 py-0.2 rounded-md">
                    ADMIN
                  </span>
                )}
              </p>
              <p className="text-[10px] text-slate-400 font-medium truncate">
                {userEmail}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Link
              href="/my-booking"
              className="flex items-center gap-1 bg-orange-50 border border-orange-200 px-2 py-1 rounded-xl text-[10px] font-bold text-orange-700"
            >
              <ClipboardCheck className="w-3 h-3 text-orange-600" />
              <span>
                {isAdmin
                  ? `รออนุมัติ ${adminPendingBatchCount}`
                  : `รอ ${myPendingCount} • อนุมัติ ${myApprovedCount}`}
              </span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              title="ออกจากระบบ"
              className="p-1.5 rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-rose-600 active:scale-95 transition-all cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Search + Actions */}
        <div className="flex items-center justify-between gap-2 sm:gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="ค้นหาห้อง เช่น FB201, Meeting..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-100/80 border border-slate-200 focus:border-orange-500 focus:bg-white rounded-2xl pl-10 pr-4 py-2 text-xs outline-none transition-all"
            />
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setShowSmartMatchModal(true)}
              className="inline-flex items-center gap-1.5 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 text-white text-xs font-black px-3.5 py-2 rounded-2xl shadow-sm active:scale-95 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-white shrink-0" />
              <span>Room Match</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowAddRoomModal(true)}
                className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3 py-2 rounded-xl shadow-sm transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">สร้างห้องใหม่</span>
              </button>
            )}

            <Link
              href="/my-booking"
              className="hidden lg:flex items-center gap-2 bg-orange-50 hover:bg-orange-100 border border-orange-200 px-3 py-1.5 rounded-xl text-xs font-bold text-orange-700 whitespace-nowrap transition-colors"
            >
              <ClipboardCheck className="w-3.5 h-3.5 text-orange-600" />
              <span>
                {isAdmin
                  ? `รออนุมัติ ${adminPendingBatchCount} คำขอ`
                  : `รออนุมัติ ${myPendingCount} • อนุมัติ ${myApprovedCount}`}
              </span>
            </Link>

            <div className="text-right hidden xl:block">
              <span className="text-[10px] text-slate-400 font-bold block uppercase">
                REALTIME
              </span>
              <span className="text-xs font-black font-mono text-slate-800">
                {currentTime || "--:--:--"}
              </span>
            </div>

            <div className="hidden lg:flex items-center gap-2 pl-2 border-l border-slate-200">
              <div className="text-right">
                <p className="text-xs font-black text-slate-800 uppercase flex items-center gap-1 justify-end">
                  {userName}
                  {isAdmin && (
                    <span className="text-[9px] bg-orange-600 text-white font-bold px-1.5 py-0.2 rounded-md">
                      ADMIN
                    </span>
                  )}
                </p>
                <p className="text-[10px] text-slate-400 font-medium">{userEmail}</p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="ออกจากระบบ"
                className="p-2 rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-rose-600 transition-all cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="p-4 sm:p-6 space-y-6 max-w-7xl w-full mx-auto">
        {/* Banner */}
        <div className="fibo-fade-up rounded-3xl p-6 sm:p-8 text-white bg-gradient-to-r from-slate-950 via-slate-900 to-orange-900 border border-slate-800 shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider bg-orange-500/20 text-orange-400 border border-orange-500/30 px-3 py-1 rounded-full">
                <Cpu className="w-3 h-3 text-orange-400" /> FIBO SMART ROOM REQUEST
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 bg-emerald-950/60 border border-emerald-500/30 px-2.5 py-0.5 rounded-full font-mono">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" /> ADMIN APPROVAL
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              Find Your Space at FIBO
            </h2>
            <p className="text-xs text-slate-300 max-w-xl leading-relaxed">
              ขอใช้ห้องปฏิบัติการและห้องประชุมแบบรายวันหรือต่อเนื่องหลายวัน (ทุกวันจันทร์/ทุกวัน) ระบบเช็คตารางชนอัตโนมัติพร้อมส่งคำขอให้แอดมินพิจารณาอนุมัติ
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5 shrink-0">
            {isAdmin && adminPendingBatchCount > 0 && (
              <Link
                href="/my-booking"
                className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs px-4 py-3 rounded-2xl shadow-md transition-all flex items-center gap-2 cursor-pointer"
              >
                <ClipboardCheck className="w-4 h-4" /> รออนุมัติ ({adminPendingBatchCount})
              </Link>
            )}
            <Link
              href="/schedule"
              className="bg-white hover:bg-orange-50 text-slate-900 hover:text-orange-600 font-bold text-xs px-5 py-3 rounded-2xl shadow-md hover:-translate-y-0.5 hover:shadow-lg transition-all flex items-center gap-2 cursor-pointer"
            >
              <Calendar className="w-4 h-4 text-orange-600" /> ตารางรวม (Timeline)
            </Link>
          </div>
        </div>

        {/* 4 Cards Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="fibo-glass-card rounded-3xl p-4 sm:p-5 flex items-center gap-3 sm:gap-4">
            <div className="w-10 sm:w-12 h-10 sm:h-12 rounded-2xl bg-orange-50 text-orange-600 border border-orange-200/60 flex items-center justify-center shrink-0">
              <Layers className="w-5 sm:w-6 h-5 sm:h-6" />
            </div>
            <div>
              <p className="text-xl sm:text-2xl font-black text-slate-900">{totalRoomsCount}</p>
              <p className="text-[11px] sm:text-xs text-slate-500 font-semibold">Total Rooms</p>
            </div>
          </div>

          <div className="fibo-glass-card rounded-3xl p-4 sm:p-5 flex items-center gap-3 sm:gap-4">
            <div className="w-10 sm:w-12 h-10 sm:h-12 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200/60 flex items-center justify-center shrink-0">
              <span className="w-3.5 sm:w-4 h-3.5 sm:h-4 rounded-full bg-emerald-500" />
            </div>
            <div>
              <p className="text-xl sm:text-2xl font-black text-emerald-600">{availableCount}</p>
              <p className="text-[11px] sm:text-xs text-slate-500 font-semibold">Available Now</p>
            </div>
          </div>

          <div className="fibo-glass-card rounded-3xl p-4 sm:p-5 flex items-center gap-3 sm:gap-4">
            <div className="w-10 sm:w-12 h-10 sm:h-12 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200/60 flex items-center justify-center shrink-0">
              <span className="w-3.5 sm:w-4 h-3.5 sm:h-4 rounded-full bg-amber-500 animate-pulse" />
            </div>
            <div>
              <p className="text-xl sm:text-2xl font-black text-amber-600">{pendingNowCount}</p>
              <p className="text-[11px] sm:text-xs text-slate-500 font-semibold">Pending Now</p>
            </div>
          </div>

          <div className="fibo-glass-card rounded-3xl p-4 sm:p-5 flex items-center gap-3 sm:gap-4">
            <div className="w-10 sm:w-12 h-10 sm:h-12 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200/60 flex items-center justify-center shrink-0">
              <span className="w-3.5 sm:w-4 h-3.5 sm:h-4 rounded-full bg-rose-500 animate-pulse" />
            </div>
            <div>
              <p className="text-xl sm:text-2xl font-black text-rose-600">{inUseCount}</p>
              <p className="text-[11px] sm:text-xs text-slate-500 font-semibold">In Use (Approved)</p>
            </div>
          </div>
        </div>

        {/* 2 Columns */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left: Rooms List */}
          <div className="lg:col-span-2 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {["All", "2", "3", "4", "5", "6"].map((fl) => (
                <button
                  key={fl}
                  type="button"
                  onClick={() => setSelectedFloor(fl)}
                  className={`px-4 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer ${
                    selectedFloor === fl
                      ? "bg-gradient-to-r from-orange-500 to-orange-600 text-white shadow-sm"
                      : "bg-white text-slate-600 border border-slate-200/80 hover:bg-slate-50"
                  }`}
                >
                  {fl === "All" ? "All Floors" : `Floor ${fl}`}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {visibleRooms.map((room) => {
                const realtimeStatus = getRoomRealtimeStatus(room.id);
                const roomTodayBookings = allBookings.filter(
                  (b) =>
                    b.room_id === room.id &&
                    b.date === todayStr &&
                    isActiveBookingStatus(b.status)
                );
                const roomTodayGcal = todayGcalEvents.filter((ev) =>
                  ev.roomIds.some((rid) => rid.toUpperCase() === room.id.toUpperCase())
                );
                const nowMs = Date.now();
                const isGcalBusyNow = roomTodayGcal.some((ev) => {
                  const s = new Date(ev.startTime).getTime();
                  const e = new Date(ev.endTime).getTime();
                  return !isNaN(s) && !isNaN(e) && nowMs >= s && nowMs < e;
                });

                return (
                  <div
                    key={room.id}
                    className="fibo-glass-card rounded-3xl p-5 flex flex-col justify-between space-y-4 hover:-translate-y-1 hover:border-orange-300 transition-all duration-200 group"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 font-mono">
                          LAB • FL {room.floor}
                        </span>
                        {realtimeStatus === "available" && isGcalBusyNow ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                            <span className="w-1.5 h-1.5 rounded-full bg-sky-500 animate-pulse" />
                            GCal In Class
                          </span>
                        ) : (
                          renderBadge(realtimeStatus)
                        )}
                      </div>

                      <div className="flex items-center justify-between">
                        <h3 className="text-xl font-black text-slate-900 group-hover:text-orange-600 transition-colors">
                          {room.id}
                        </h3>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenEditModal(room);
                            }}
                            title="แก้ไขข้อมูลห้อง"
                            className="p-1.5 rounded-xl text-slate-400 hover:text-orange-600 hover:bg-orange-50 active:scale-95 transition-all cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <p className="text-xs text-slate-500 flex items-center gap-1.5 font-medium">
                        <Users className="w-3.5 h-3.5 text-orange-500" />
                        {room.capacity} people • {room.type}
                      </p>
                    </div>

                    <div className="space-y-3 pt-3 border-t border-slate-100">
                      <div className="flex items-center justify-between text-[11px] gap-1.5">
                        <span className="text-slate-400 font-medium">คิววันนี้</span>
                        <div className="flex flex-wrap items-center justify-end gap-1">
                          {roomTodayGcal.length > 0 && (
                            <span className="font-bold text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-lg">
                              GCal {roomTodayGcal.length}
                            </span>
                          )}
                          <span className="font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-lg">
                            {roomTodayBookings.length > 0
                              ? `จอง ${roomTodayBookings.length}`
                              : roomTodayGcal.length > 0
                              ? "ว่างนอกคาบ"
                              : "ว่างทั้งวัน"}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleOpenModal(room)}
                        className="w-full py-2.5 px-4 rounded-2xl bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 text-white font-bold text-xs shadow-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Zap className="w-3.5 h-3.5" /> ขอใช้ห้อง / จองห้อง
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column: Request Status Summary & Active Bookings */}
          <div className="space-y-4">
            <div className="fibo-glass-card rounded-3xl p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase text-slate-700 flex items-center gap-1.5">
                  <ClipboardCheck className="w-3.5 h-3.5 text-orange-500" /> MY REQUESTS
                </span>
                <Link
                  href="/my-booking"
                  className="text-[11px] font-bold text-orange-600 hover:underline"
                >
                  จัดการคำขอ →
                </Link>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-2xl bg-amber-50 border border-amber-200/80 p-2.5 text-center">
                  <p className="text-lg font-black text-amber-700">{myPendingCount}</p>
                  <p className="text-[10px] font-bold text-amber-800">รออนุมัติ</p>
                </div>
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200/80 p-2.5 text-center">
                  <p className="text-lg font-black text-emerald-700">{myApprovedCount}</p>
                  <p className="text-[10px] font-bold text-emerald-800">อนุมัติแล้ว</p>
                </div>
                <div className="rounded-2xl bg-rose-50 border border-rose-200/80 p-2.5 text-center">
                  <p className="text-lg font-black text-rose-700">{myRejectedCount}</p>
                  <p className="text-[10px] font-bold text-rose-800">ไม่อนุมัติ</p>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                ไม่จำกัดโควต้า 4 ชม. สามารถส่งคำขอจองหลายวันและติดตามผลอนุมัติจากแอดมินได้ทันที (จำกัด 1 คนต่อ 1 ห้องในช่วงเวลาเดียวกัน)
              </p>
            </div>

            <div className="fibo-glass-card rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase text-slate-700">
                  UPCOMING & PENDING ({myActiveBookings.length})
                </span>
                <Link
                  href="/my-booking"
                  className="text-[11px] font-bold text-orange-600 hover:underline cursor-pointer"
                >
                  View all
                </Link>
              </div>

              {myActiveBookings.length === 0 ? (
                <div className="py-8 text-center space-y-2">
                  <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <p className="text-xs text-slate-400 font-medium">
                    ยังไม่มีรายการคำขอจองที่ใช้งานอยู่
                  </p>
                </div>
              ) : (
                myActiveBookings.slice(0, 4).map((b) => (
                  <div
                    key={b.id}
                    className="p-4 rounded-2xl border border-slate-200/80 bg-white/80 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-lg font-black text-slate-900">
                        {b.room_id}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                          b.status === "approved" || b.status === "checked_in"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {b.status === "approved" || b.status === "checked_in"
                          ? "อนุมัติแล้ว"
                          : "รออนุมัติจากแอดมิน"}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-slate-700 truncate">{b.title}</p>
                    <p className="text-[11px] text-slate-500 font-medium">
                      วันที่ {b.date} | {formatTimeShort(b.start_time)} –{" "}
                      {formatTimeShort(b.end_time)} ({b.duration_hours} ชม.)
                    </p>

                    <Link
                      href="/my-booking"
                      className="w-full py-2 px-3 rounded-xl bg-slate-900 hover:bg-orange-600 text-white font-bold text-[11px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <span>ดูรายละเอียด / สถานะคำขอ</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Modal: Edit Room (Admin) */}
      {editingRoom && isAdmin && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase text-orange-600 font-mono">
                  ADMIN ROOM CONTROL
                </span>
                <h3 className="text-lg font-black text-slate-900">
                  แก้ไขข้อมูลห้อง {editingRoom.id}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingRoom(null)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateRoom} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  รหัส / ชื่อห้อง
                </label>
                <input
                  type="text"
                  required
                  value={editRoomId}
                  onChange={(e) => setEditRoomId(e.target.value)}
                  placeholder="เช่น FB201, FB405"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold uppercase outline-none focus:border-orange-500 transition-all"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    ชั้น (Floor)
                  </label>
                  <select
                    value={editRoomFloor}
                    onChange={(e) => setEditRoomFloor(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-orange-500"
                  >
                    {[2, 3, 4, 5, 6].map((fl) => (
                      <option key={fl} value={fl}>
                        ชั้น {fl}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    ความจุ (จำนวนคน)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={editRoomCapacity}
                    onChange={(e) => setEditRoomCapacity(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-bold outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ประเภทห้อง
                </label>
                <select
                  value={editRoomType}
                  onChange={(e) => setEditRoomType(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:border-orange-500"
                >
                  <option value="Lecture Room">Lecture Room</option>
                  <option value="Meeting Room">Meeting Room</option>
                  <option value="Lab / Workshop">Lab / Workshop</option>
                  <option value="Seminar Room">Seminar Room</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isDeletingRoom || isUpdatingRoom}
                  onClick={handleDeleteRoom}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-rose-200 text-xs font-bold text-rose-600 hover:bg-rose-50 active:scale-95 disabled:opacity-50 transition-all cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isDeletingRoom ? "กำลังลบ..." : "ลบห้องนี้"}</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingRoom(null)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={isUpdatingRoom || isDeletingRoom}
                    className="px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-xs font-bold shadow-md shadow-orange-600/20 cursor-pointer"
                  >
                    {isUpdatingRoom ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Room Match */}
      {showSmartMatchModal && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-orange-500 text-white flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">FIBO Room Matcher</h3>
                  <p className="text-[11px] text-slate-500">
                    แนะนำห้องที่ว่างและเหมาะสมที่สุดให้คุณทันที
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSmartMatchModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 flex items-center justify-between">
                <span>จำนวนผู้ใช้งาน</span>
                <span className="text-orange-600 font-black">{smartPeopleGroup} คน</span>
              </label>
              <div className="grid grid-cols-4 gap-2">
                {[2, 4, 8, 15].map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setSmartPeopleGroup(cnt)}
                    className={`py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      smartPeopleGroup === cnt
                        ? "bg-orange-500 text-white border-orange-500"
                        : "bg-slate-50 text-slate-600 border-slate-200"
                    }`}
                  >
                    {cnt} คน
                  </button>
                ))}
              </div>
            </div>

            {smartRoom ? (
              <div className="bg-orange-50/70 border border-orange-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase text-orange-600 bg-orange-100 px-2.5 py-0.5 rounded-full">
                    BEST MATCH
                  </span>
                  <span className="text-xs font-bold text-emerald-600">● ว่างพร้อมใช้</span>
                </div>

                <div>
                  <h4 className="text-2xl font-black text-slate-900">{smartRoom.id}</h4>
                  <p className="text-xs text-slate-600">
                    ชั้น {smartRoom.floor} • รองรับ {smartRoom.capacity} คน ({smartRoom.type})
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setShowSmartMatchModal(false);
                    handleOpenModal(smartRoom);
                  }}
                  className="w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  เลือกขอใช้ห้อง {smartRoom.id} ทันที <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="text-center py-6 text-xs text-slate-400">
                ขณะนี้ไม่มีห้องว่างที่ตรงตามเงื่อนไข
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Multi-Day Request Form + Conflict Resolution */}
      {modalRoom && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-5 sm:p-6 space-y-5 shadow-2xl max-h-[92vh] overflow-y-auto overflow-x-hidden">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-orange-600 font-mono">
                  ROOM REQUEST & ADMIN APPROVAL
                </span>
                <h3 className="text-xl font-black text-slate-900">
                  ส่งคำขอใช้ห้อง {modalRoom.id}
                </h3>
                <p className="text-xs text-slate-500">
                  ชั้น {modalRoom.floor} • รองรับ {modalRoom.capacity} คน ({modalRoom.type})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalRoom(null)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmBooking} className="space-y-5">
              {/* Section 1: ข้อมูลผู้ขอใช้ห้อง & จุดประสงค์ */}
              <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-4 space-y-4">
                <p className="text-xs font-black text-slate-800 uppercase tracking-wider">
                  1. ข้อมูลผู้ขอใช้ห้องและวัตถุประสงค์
                </p>

                {/* สถานะ/ระดับชั้นผู้ขอ */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    ระดับผู้ขอใช้ห้อง <span className="text-rose-500">*</span>
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(Object.keys(REQUESTER_LEVEL_LABELS) as RequesterLevel[]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setRequesterLevel(lvl)}
                        className={`py-2 px-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                          requesterLevel === lvl
                            ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {REQUESTER_LEVEL_LABELS[lvl]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* ประเภทจุดประสงค์ */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    ประเภทการใช้งาน <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(PURPOSE_TYPE_LABELS) as PurposeType[]).map((pt) => (
                      <button
                        key={pt}
                        type="button"
                        onClick={() => setPurposeType(pt)}
                        className={`py-1.5 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                          purposeType === pt
                            ? "bg-orange-600 text-white border-orange-600 shadow-sm"
                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {PURPOSE_TYPE_LABELS[pt]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {purposeType === "course"
                        ? "รหัสและชื่อรายวิชา *"
                        : "ชื่อโครงการ / รายละเอียดกิจกรรม (ถ้ามี)"}
                    </label>
                    <input
                      type="text"
                      required={purposeType === "course"}
                      value={courseName}
                      onChange={(e) => setCourseName(e.target.value)}
                      placeholder={
                        purposeType === "course"
                          ? "เช่น FRA221 Digital Electronics"
                          : "เช่น เตรียมแข่ง ABU Robocon, วิจัย LAB"
                      }
                      className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium outline-none focus:border-orange-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      หัวข้อการขอใช้ห้อง <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      placeholder="เช่น ติวแล็บ, ทดสอบหุ่นยนต์, ประชุมทีม"
                      className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium outline-none focus:border-orange-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      เบอร์ติดต่อ <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        required
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        placeholder="08x-xxx-xxxx"
                        className="w-full bg-white border border-slate-200 rounded-xl pl-8 pr-3 py-2.5 text-xs font-bold outline-none focus:border-orange-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      จำนวนผู้ใช้งาน (คน)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={modalRoom.capacity}
                      value={formPeople}
                      onChange={(e) => setFormPeople(Number(e.target.value))}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none focus:border-orange-500"
                    />
                  </div>

                  <label className="flex items-center gap-2.5 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 cursor-pointer hover:border-sky-400 transition-colors">
                    <input
                      type="checkbox"
                      checked={needAircon}
                      onChange={(e) => setNeedAircon(e.target.checked)}
                      className="w-4 h-4 accent-orange-600 rounded cursor-pointer"
                    />
                    <Wind className="w-4 h-4 text-sky-600 shrink-0" />
                    <span className="text-xs font-bold text-slate-800">ขอใช้เครื่องปรับอากาศ</span>
                  </label>
                </div>
              </div>

              {/* Section 2: รูปแบบวันและเวลา */}
              <div className="bg-slate-50/80 border border-slate-200/80 rounded-2xl p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Repeat className="w-3.5 h-3.5 text-orange-600" />
                    2. รูปแบบวันและช่วงเวลาที่ขอใช้
                  </p>
                  <span className="text-[11px] text-slate-500 font-medium">
                    จองล่วงหน้าได้สูงสุด 6 เดือน (สูงสุด 60 วัน/คำขอ)
                  </span>
                </div>

                <div className="grid grid-cols-3 bg-slate-200/70 p-1 rounded-xl gap-1">
                  {[
                    { id: "single", label: "วันเดียว" },
                    { id: "weekly", label: "รายสัปดาห์ (ระบุวัน)" },
                    { id: "daily", label: "ต่อเนื่องทุกวัน" },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setRecurrenceType(tab.id as RecurrenceType);
                        setSlotOverrides({});
                      }}
                      className={`py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        recurrenceType === tab.id
                          ? "bg-white text-slate-900 shadow-sm"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {recurrenceType === "weekly" && (
                  <div className="space-y-1.5">
                    <span className="text-xs font-bold text-slate-700 block">
                      เลือกวันในสัปดาห์ (เลือกได้หลายวัน)
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {WEEKDAY_OPTIONS.map((wd) => {
                        const active = selectedWeekdays.includes(wd.value);
                        return (
                          <button
                            key={wd.value}
                            type="button"
                            onClick={() => {
                              toggleWeekday(wd.value);
                              setSlotOverrides({});
                            }}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                              active
                                ? "bg-orange-600 text-white border-orange-600"
                                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                            }`}
                          >
                            {wd.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {recurrenceType === "single" ? "วันที่ใช้งาน" : "ตั้งแต่วันที่"}
                    </label>
                    <input
                      type="date"
                      value={formDate}
                      min={todayStr}
                      max={maxAdvanceDateStr}
                      onChange={(e) => {
                        setFormDate(e.target.value);
                        if (e.target.value > formEndDate) {
                          setFormEndDate(e.target.value);
                        }
                        setSlotOverrides({});
                      }}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none focus:border-orange-500"
                    />
                  </div>

                  {recurrenceType !== "single" && (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        ถึงวันที่
                      </label>
                      <input
                        type="date"
                        value={formEndDate}
                        min={formDate}
                        max={maxAdvanceDateStr}
                        onChange={(e) => {
                          setFormEndDate(e.target.value);
                          setSlotOverrides({});
                        }}
                        className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold outline-none focus:border-orange-500"
                      />
                    </div>
                  )}
                </div>

                {/* Time Picker แบบ 24 ชั่วโมง (เวอร์ชันเดิม) */}
                {(() => {
                  const [sh, sm] = formStart.split(":").map(Number);
                  const [eh, em] = formEnd.split(":").map(Number);
                  const sMin = (sh || 0) * 60 + (sm || 0);
                  let eMin = (eh || 0) * 60 + (em || 0);
                  if (eMin <= sMin) eMin += 24 * 60;
                  const durationHrs = Number(((eMin - sMin) / 60).toFixed(2));

                  return (
                    <div className="space-y-3 bg-white border border-slate-200 rounded-2xl p-4">
                      <div className="text-center space-y-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          SET YOUR TIME (24H)
                        </span>
                        <p className="text-xs text-slate-500">
                          กดเลือก Start หรือ End แล้วจิ้มชั่วโมงและนาทีด้านล่าง
                        </p>
                      </div>

                      <div className="flex items-center justify-center gap-3 py-1">
                        <button
                          type="button"
                          onClick={() => setActiveTimePicker("start")}
                          className={`text-center px-4 py-2 rounded-2xl transition-all cursor-pointer ${
                            activeTimePicker === "start"
                              ? "bg-white shadow-md border-2 border-orange-500 scale-105"
                              : "bg-slate-100 border border-slate-200"
                          }`}
                        >
                          <span className="block text-[10px] font-bold text-slate-400 uppercase">
                            Start
                          </span>
                          <span
                            className={`text-xl font-black font-mono ${
                              activeTimePicker === "start" ? "text-orange-600" : "text-slate-800"
                            }`}
                          >
                            {formStart}
                          </span>
                        </button>

                        <span className="text-slate-400 text-base font-bold">→</span>

                        <button
                          type="button"
                          onClick={() => setActiveTimePicker("end")}
                          className={`text-center px-4 py-2 rounded-2xl transition-all cursor-pointer ${
                            activeTimePicker === "end"
                              ? "bg-white shadow-md border-2 border-sky-500 scale-105"
                              : "bg-slate-100 border border-slate-200"
                          }`}
                        >
                          <span className="block text-[10px] font-bold text-slate-400 uppercase">
                            End
                          </span>
                          <span
                            className={`text-xl font-black font-mono ${
                              activeTimePicker === "end" ? "text-sky-600" : "text-slate-800"
                            }`}
                          >
                            {formEnd}
                          </span>
                        </button>
                      </div>

                      <div className="text-center">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-orange-100 text-orange-800 border border-orange-200">
                          <Clock className="w-3.5 h-3.5 text-orange-600" />
                          ระยะเวลาใช้งาน: {durationHrs} ชั่วโมง / วัน
                        </span>
                      </div>

                      <div className="bg-slate-50 rounded-xl border border-slate-200 p-3">
                        <div className="grid grid-cols-2 gap-2 text-center text-[10px] font-black text-slate-400 border-b border-slate-200 pb-1.5 mb-1.5">
                          <span>HOURS</span>
                          <span>MINUTES</span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 h-36">
                          <div className="overflow-y-auto space-y-1 pr-1">
                            {Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0")).map(
                              (hour) => {
                                const currentVal =
                                  activeTimePicker === "start" ? formStart : formEnd;
                                const [currH, currM] = currentVal.split(":");
                                const isSelected = currH === hour;

                                const isPastHour =
                                  recurrenceType === "single" &&
                                  activeTimePicker === "start" &&
                                  formDate === todayStr &&
                                  Number(hour) < new Date().getHours();

                                return (
                                  <button
                                    key={hour}
                                    type="button"
                                    disabled={isPastHour}
                                    onClick={() => {
                                      const newTime = `${hour}:${currM}`;
                                      if (activeTimePicker === "start") setFormStart(newTime);
                                      else setFormEnd(newTime);
                                    }}
                                    className={`w-full py-1.5 text-xs font-bold font-mono rounded-lg transition-all cursor-pointer ${
                                      isPastHour
                                        ? "text-slate-300 line-through cursor-not-allowed bg-slate-100"
                                        : isSelected
                                        ? activeTimePicker === "start"
                                          ? "bg-orange-500 text-white"
                                          : "bg-sky-500 text-white"
                                        : "text-slate-600 hover:bg-white"
                                    }`}
                                  >
                                    {hour}
                                  </button>
                                );
                              }
                            )}
                          </div>

                          <div className="overflow-y-auto space-y-1 pr-1">
                            {[
                              "00",
                              "05",
                              "10",
                              "15",
                              "20",
                              "25",
                              "30",
                              "35",
                              "40",
                              "45",
                              "50",
                              "55",
                            ].map((minute) => {
                              const currentVal =
                                activeTimePicker === "start" ? formStart : formEnd;
                              const [currH, currM] = currentVal.split(":");
                              const isSelected = currM === minute;
                              const slotTime = `${currH}:${minute}`;

                              const isSingleToday =
                                recurrenceType === "single" &&
                                activeTimePicker === "start" &&
                                formDate === todayStr;
                              const slotConflict = isSingleToday
                                ? getRoomSlotConflict(modalRoom.id, formDate, slotTime, formEnd)
                                : null;
                              const isPast =
                                isSingleToday && slotConflict === "เลยเวลาเริ่มต้นของวันนี้แล้ว";
                              const isDisabled = Boolean(isPast);

                              return (
                                <button
                                  key={minute}
                                  type="button"
                                  disabled={isDisabled}
                                  onClick={() => {
                                    const newTime = `${currH}:${minute}`;
                                    if (activeTimePicker === "start") setFormStart(newTime);
                                    else setFormEnd(newTime);
                                  }}
                                  className={`w-full py-1.5 text-xs font-bold font-mono rounded-lg transition-all cursor-pointer ${
                                    isDisabled
                                      ? "text-slate-300 line-through cursor-not-allowed bg-slate-100"
                                      : isSelected
                                      ? activeTimePicker === "start"
                                        ? "bg-orange-500 text-white"
                                        : "bg-sky-500 text-white"
                                      : "text-slate-600 hover:bg-white"
                                  }`}
                                >
                                  {minute} {isPast ? "(ผ่านแล้ว)" : ""}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Section 3: ตรวจสอบตารางชนรายวัน & ย้ายห้องเฉพาะวันที่ชน */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-orange-600" />
                    3. ตรวจสอบตารางว่างแต่ละวัน ({slotPreviews.length} วัน)
                  </p>
                  {gcalRangeLoading && (
                    <span className="text-[11px] font-bold text-sky-600">
                      กำลังเช็ค Google Calendar...
                    </span>
                  )}
                </div>

                {generatedRecurrence.truncated && (
                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 font-medium">
                    ระบบตัดรอบการแสดงผลสูงสุด 60 วันต่อ 1 คำขอ
                  </p>
                )}

                {unresolvedConflictCount > 0 && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 space-y-1">
                    <p className="font-black flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      พบวันที่มีผู้ใช้งานหรือตารางสอนอยู่แล้ว {unresolvedConflictCount} วัน
                    </p>
                    <p className="text-[11px] text-rose-700">
                      คุณสามารถเลือกย้ายไปห้องอื่นที่ว่าง ปรับเวลาเฉพาะวันนั้น หรือกดข้ามวันดังกล่าวได้ด้านล่าง
                    </p>
                  </div>
                )}

                {slotPreviews.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-4">
                    ไม่พบวันที่ตรงกับเงื่อนไขในช่วงวันที่ที่เลือก
                  </p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {slotPreviews.map((slot) => (
                      <div
                        key={slot.date}
                        className={`rounded-xl border p-3 text-xs space-y-2 ${
                          slot.skipped
                            ? "bg-slate-50 border-slate-200 opacity-60"
                            : slot.conflict
                            ? "bg-rose-50/70 border-rose-200"
                            : slot.isMoved
                            ? "bg-amber-50/70 border-amber-200"
                            : "bg-emerald-50/50 border-emerald-200/80"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-black text-slate-900">
                              {formatThaiShortDate(slot.date)}
                            </span>
                            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-800">
                              {slot.roomId} • {slot.startTime}–{slot.endTime}
                            </span>
                            {slot.isMoved && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full">
                                <ArrowRightLeft className="w-3 h-3" />
                                ย้ายจาก {slot.originalRoomId}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            {!slot.skipped && !slot.conflict && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" /> ว่าง
                              </span>
                            )}
                            {slotPreviews.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateSlotOverride(slot.date, { skipped: !slot.skipped })
                                }
                                className="px-2 py-1 rounded-lg text-[10px] font-bold border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
                              >
                                {slot.skipped ? "คืนวันนี้" : "ข้ามวันนี้"}
                              </button>
                            )}
                          </div>
                        </div>

                        {slot.conflict && !slot.skipped && (
                          <p className="text-[11px] font-semibold text-rose-700">
                            {slot.conflict}
                          </p>
                        )}

                        {!slot.skipped && (slot.originalConflict || slot.isMoved) && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <select
                              value={slot.roomId}
                              onChange={(e) =>
                                updateSlotOverride(slot.date, { roomId: e.target.value })
                              }
                              className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-slate-800 outline-none focus:border-orange-500"
                            >
                              <option value={modalRoom.id}>
                                {modalRoom.id} (ห้องเดิม)
                              </option>
                              {slot.freeAlternateRooms.map((alt) => (
                                <option key={alt.id} value={alt.id}>
                                  ย้ายไป {alt.id} (ชั้น {alt.floor} • {alt.capacity} คน)
                                </option>
                              ))}
                            </select>

                            <select
                              value={slot.startTime}
                              onChange={(e) =>
                                updateSlotOverride(slot.date, { startTime: e.target.value })
                              }
                              className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-bold font-mono outline-none focus:border-orange-500"
                            >
                              {!TIME_SELECT_OPTIONS.includes(slot.startTime) && (
                                <option value={slot.startTime}>{slot.startTime}</option>
                              )}
                              {TIME_SELECT_OPTIONS.map((t) => (
                                <option key={`s-${t}`} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                            <span className="text-slate-400">–</span>
                            <select
                              value={slot.endTime}
                              onChange={(e) =>
                                updateSlotOverride(slot.date, { endTime: e.target.value })
                              }
                              className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-bold font-mono outline-none focus:border-orange-500"
                            >
                              {!TIME_SELECT_OPTIONS.includes(slot.endTime) && (
                                <option value={slot.endTime}>{slot.endTime}</option>
                              )}
                              {TIME_SELECT_OPTIONS.map((t) => (
                                <option key={`e-${t}`} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Section 4: สรุปคำขอก่อนส่ง */}
              <div className="rounded-2xl bg-slate-900 text-white p-4 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-black text-orange-400 uppercase tracking-wider text-[11px]">
                    สรุปคำขอที่จะส่งให้แอดมิน
                  </span>
                  <span className="font-mono font-bold text-slate-300">
                    {batchSummary.summaryText}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-slate-300">
                  <div>
                    <span className="text-slate-400 block">จำนวนวัน</span>
                    <span className="font-bold text-white">{batchSummary.totalDays} วัน</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">ระยะเวลา</span>
                    <span className="font-bold text-white">{batchSummary.spanLabel}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">รวมชั่วโมง</span>
                    <span className="font-bold text-white">{batchSummary.totalHours} ชม.</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">เครื่องปรับอากาศ</span>
                    <span className="font-bold text-white">
                      {needAircon ? "ขอใช้แอร์" : "ไม่ใช้แอร์"}
                    </span>
                  </div>
                </div>

                {movedPreviewSlots.length > 0 && (
                  <div className="pt-2 border-t border-white/10 space-y-1">
                    <p className="text-[11px] font-bold text-amber-300">
                      วันที่มีการย้ายห้อง/ปรับเวลา ({movedPreviewSlots.length} วัน):
                    </p>
                    <ul className="space-y-0.5 text-[11px] text-slate-200">
                      {movedPreviewSlots.map((m) => (
                        <li key={m.date}>
                          • {formatThaiShortDate(m.date)}: {m.originalRoomId} → {m.roomId} ({m.startTime}–{m.endTime} น.)
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {skippedCount > 0 && (
                  <p className="text-[11px] text-slate-400">
                    * ข้ามวันที่ไม่ว่างออกแล้ว {skippedCount} วัน
                  </p>
                )}
              </div>

              {submitError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-bold text-rose-700">
                  {submitError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalRoom(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={
                    isSubmitting ||
                    gcalRangeLoading ||
                    activePreviewSlots.length === 0 ||
                    unresolvedConflictCount > 0
                  }
                  className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-bold shadow-md cursor-pointer"
                >
                  {isSubmitting ? "กำลังส่งคำขอ..." : "ส่งคำขอให้แอดมินอนุมัติ"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal สร้างห้องใหม่ Admin */}
      {showAddRoomModal && isAdmin && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase text-emerald-600">
                  ADMIN MANAGEMENT
                </span>
                <h3 className="text-lg font-black text-slate-900">
                  เพิ่มห้องใหม่เข้าสู่ระบบ
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddRoomModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateRoom} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  รหัสห้อง (เช่น FB405)
                </label>
                <input
                  type="text"
                  required
                  value={newRoomId}
                  onChange={(e) => setNewRoomId(e.target.value)}
                  placeholder="FB..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-bold uppercase outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    ชั้น (Floor)
                  </label>
                  <select
                    value={newRoomFloor}
                    onChange={(e) => setNewRoomFloor(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none"
                  >
                    {[2, 3, 4, 5, 6].map((fl) => (
                      <option key={fl} value={fl}>
                        ชั้น {fl}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    ความจุ (จำนวนคน)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={newRoomCapacity}
                    onChange={(e) => setNewRoomCapacity(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-bold outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ประเภทห้อง
                </label>
                <select
                  value={newRoomType}
                  onChange={(e) => setNewRoomType(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold outline-none"
                >
                  <option value="Lecture Room">Lecture Room</option>
                  <option value="Meeting Room">Meeting Room</option>
                  <option value="Lab / Workshop">Lab / Workshop</option>
                  <option value="Seminar Room">Seminar Room</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddRoomModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isCreatingRoom}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  {isCreatingRoom ? "กำลังสร้าง..." : "บันทึกห้องใหม่"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
