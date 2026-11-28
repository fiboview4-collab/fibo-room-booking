import { supabase } from "./supabase";

export type RequesterLevel = "bachelor" | "master" | "phd" | "staff";
export type PurposeType = "course" | "competition" | "research" | "meeting" | "other";
export type RecurrenceType = "single" | "weekly" | "daily";

export const REQUESTER_LEVEL_LABELS: Record<RequesterLevel, string> = {
  bachelor: "นักศึกษา ป.ตรี",
  master: "นักศึกษา ป.โท",
  phd: "นักศึกษา ป.เอก",
  staff: "อาจารย์ / เจ้าหน้าที่",
};

export const REQUESTER_LEVEL_SHORT: Record<RequesterLevel, string> = {
  bachelor: "ป.ตรี",
  master: "ป.โท",
  phd: "ป.เอก",
  staff: "อาจารย์/จนท.",
};

export const PURPOSE_TYPE_LABELS: Record<PurposeType, string> = {
  course: "รายวิชา / การเรียนการสอน",
  competition: "งานแข่ง / เตรียมแข่ง",
  research: "งานวิจัย / โปรเจกต์",
  meeting: "ประชุม / กิจกรรม",
  other: "อื่นๆ",
};

export const ACTIVE_BOOKING_STATUSES = ["pending", "approved", "checked_in"] as const;

export function isActiveBookingStatus(status?: string | null): boolean {
  return status === "pending" || status === "approved" || status === "checked_in";
}

export interface BookingSlotInput {
  date: string; // YYYY-MM-DD
  roomId: string;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  originalRoomId?: string;
  movedNote?: string;
}

export interface BatchBookingPayload {
  title: string;
  requesterLevel: RequesterLevel;
  purposeType: PurposeType;
  courseName?: string;
  contactPhone: string;
  needAircon: boolean;
  attendees: number;
  recurrenceType: RecurrenceType;
  slots: BookingSlotInput[];
}

export function getBangkokDateStr(offsetDays = 0): string {
  const now = new Date();
  const bangkokStr = now.toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
  if (offsetDays === 0) return bangkokStr;
  const [y, m, d] = bangkokStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return dt.toISOString().split("T")[0];
}

export function addDaysIso(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().split("T")[0];
}

/**
 * Get day of week index (0 = Sun, 1 = Mon, ... 6 = Sat) for YYYY-MM-DD in UTC.
 */
export function getIsoWeekday(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function generateRecurrenceDates(
  mode: RecurrenceType,
  startDate: string,
  endDate: string,
  weekdays: number[], // 0..6 (0=Sun, 1=Mon..6=Sat)
  maxOccurrences = 60
): { dates: string[]; truncated: boolean } {
  if (!startDate) return { dates: [], truncated: false };
  if (mode === "single") {
    return { dates: [startDate], truncated: false };
  }

  const effectiveEnd = endDate && endDate >= startDate ? endDate : startDate;
  const maxAllowedEnd = getBangkokDateStr(180);
  const cappedEnd = effectiveEnd > maxAllowedEnd ? maxAllowedEnd : effectiveEnd;

  const selectedSet = new Set(weekdays);
  const results: string[] = [];
  let truncated = false;

  let cursor = startDate;
  let safety = 0;
  while (cursor <= cappedEnd && safety < 200) {
    if (mode === "daily" || selectedSet.has(getIsoWeekday(cursor))) {
      if (results.length >= maxOccurrences) {
        truncated = true;
        break;
      }
      results.push(cursor);
    }
    cursor = addDaysIso(cursor, 1);
    safety += 1;
  }

  return { dates: results, truncated };
}

export function computeSlotTimestamps(
  dateStr: string,
  startHHmm: string,
  endHHmm: string
): { startObj: Date; endObj: Date; durationHours: number } {
  const startObj = new Date(`${dateStr}T${startHHmm}:00+07:00`);
  let endObj = new Date(`${dateStr}T${endHHmm}:00+07:00`);

  if (endObj.getTime() <= startObj.getTime()) {
    endObj = new Date(endObj.getTime() + 24 * 60 * 60 * 1000);
  }

  const durationHours = Number(
    ((endObj.getTime() - startObj.getTime()) / (1000 * 60 * 60)).toFixed(2)
  );

  return { startObj, endObj, durationHours };
}

export function formatThaiSpanLabel(startDate: string, endDate: string, totalDays: number): string {
  if (totalDays <= 1 || !startDate || !endDate || endDate <= startDate) {
    return `${totalDays} วัน`;
  }

  const [sy, sm, sd] = startDate.split("-").map(Number);
  const [ey, em, ed] = endDate.split("-").map(Number);
  const diffDays = Math.round(
    (Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86400000
  ) + 1;

  if (diffDays >= 28) {
    const months = Math.floor(diffDays / 30);
    const remDays = diffDays % 30;
    const remWeeks = Math.floor(remDays / 7);
    if (months >= 1) {
      return remWeeks > 0
        ? `${months} เดือน ${remWeeks} สัปดาห์`
        : `${months} เดือน`;
    }
  }

  if (diffDays >= 7) {
    const weeks = Math.floor(diffDays / 7);
    const rem = diffDays % 7;
    return rem > 0 ? `${weeks} สัปดาห์ ${rem} วัน` : `${weeks} สัปดาห์`;
  }

  return `${diffDays} วัน`;
}

export function formatBatchDurationSummary(
  slots: { date: string; durationHours: number }[]
): {
  totalDays: number;
  totalHours: number;
  startDate: string;
  endDate: string;
  spanLabel: string;
  summaryText: string;
} {
  if (slots.length === 0) {
    return {
      totalDays: 0,
      totalHours: 0,
      startDate: "",
      endDate: "",
      spanLabel: "0 วัน",
      summaryText: "0 วัน · 0 ชม.",
    };
  }

  const sortedDates = [...new Set(slots.map((s) => s.date))].sort();
  const startDate = sortedDates[0];
  const endDate = sortedDates[sortedDates.length - 1];
  const totalDays = slots.length;
  const totalHours = Number(
    slots.reduce((acc, s) => acc + (Number(s.durationHours) || 0), 0).toFixed(2)
  );
  const spanLabel = formatThaiSpanLabel(startDate, endDate, totalDays);
  const summaryText =
    totalDays > 1
      ? `${totalDays} วัน (ช่วง ${spanLabel}) · รวม ${totalHours} ชม.`
      : `1 วัน · ${totalHours} ชม.`;

  return { totalDays, totalHours, startDate, endDate, spanLabel, summaryText };
}

export async function createBookingBatch(payload: BatchBookingPayload) {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user || !user.email) {
    throw new Error("กรุณาเข้าสู่ระบบก่อนทำรายการจอง");
  }

  const cleanPhone = payload.contactPhone.trim();
  if (!cleanPhone) {
    throw new Error("กรุณากรอกเบอร์ติดต่อ");
  }

  if (payload.purposeType === "course" && !payload.courseName?.trim()) {
    throw new Error("กรุณาระบุรหัสหรือชื่อรายวิชาที่จะขอใช้ห้อง");
  }

  const cleanTitle = payload.title.trim() || payload.courseName?.trim() || "";
  if (!cleanTitle) {
    throw new Error("กรุณากรอกหัวข้อหรือวัตถุประสงค์การใช้งานห้อง");
  }

  if (!payload.slots || payload.slots.length === 0) {
    throw new Error("กรุณาเลือกอย่างน้อย 1 วันในการจอง");
  }

  if (payload.slots.length > 60) {
    throw new Error("สามารถจองต่อเนื่องได้สูงสุด 60 วันต่อ 1 คำขอ");
  }

  const nowMs = Date.now();
  const maxAdvanceMs = nowMs + 185 * 24 * 60 * 60 * 1000;

  const parsedSlots = payload.slots.map((slot) => {
    const { startObj, endObj, durationHours } = computeSlotTimestamps(
      slot.date,
      slot.startTime,
      slot.endTime
    );
    const startMs = startObj.getTime();
    const endMs = endObj.getTime();

    if (isNaN(startMs) || isNaN(endMs) || durationHours <= 0) {
      throw new Error(`ช่วงเวลาของวันที่ ${slot.date} ไม่ถูกต้อง`);
    }
    if (startMs < nowMs - 5 * 60 * 1000) {
      throw new Error(`ไม่สามารถจองเวลาย้อนหลังในวันที่ ${slot.date} ได้`);
    }
    if (startMs > maxAdvanceMs) {
      throw new Error("สามารถจองล่วงหน้าได้สูงสุด 6 เดือน (180 วัน)");
    }

    return {
      ...slot,
      startObj,
      endObj,
      startMs,
      endMs,
      durationHours,
    };
  });

  // 1. Check self-overlap inside the batch itself
  for (let i = 0; i < parsedSlots.length; i++) {
    for (let j = i + 1; j < parsedSlots.length; j++) {
      const a = parsedSlots[i];
      const b = parsedSlots[j];
      if (a.startMs < b.endMs && a.endMs > b.startMs) {
        throw new Error(
          `รายการในคำขอเดียวกันมีช่วงเวลาซ้อนทับกัน (${a.date} ${a.startTime}–${a.endTime})`
        );
      }
    }
  }

  const minDate = parsedSlots.map((s) => s.date).sort()[0];
  const maxDate = parsedSlots.map((s) => s.date).sort().slice(-1)[0];

  // 2. Check existing active bookings in Supabase (user's 1-room-at-a-time + target room conflicts)
  const { data: activeBookings, error: bookingsErr } = await supabase
    .from("bookings")
    .select("*")
    .in("status", [...ACTIVE_BOOKING_STATUSES])
    .gte("date", minDate)
    .lte("date", addDaysIso(maxDate, 1));

  if (bookingsErr) {
    throw new Error("ไม่สามารถตรวจสอบตารางห้องได้: " + bookingsErr.message);
  }

  for (const slot of parsedSlots) {
    // 2a. User 1-room rule: cannot book another overlapping slot at the same time
    const userOverlap = (activeBookings || []).find((b) => {
      if (b.email !== user.email) return false;
      const bStart = new Date(b.start_time).getTime();
      const bEnd = new Date(b.end_time).getTime();
      if (isNaN(bStart) || isNaN(bEnd)) return false;
      return slot.startMs < bEnd && slot.endMs > bStart;
    });

    if (userOverlap) {
      throw new Error(
        `คุณมีรายการจองห้อง ${userOverlap.room_id} ในวันที่ ${slot.date} ช่วงเวลาเดียวกันอยู่แล้ว (จำกัด 1 คน 1 ห้องต่อช่วงเวลา)`
      );
    }

    // 2b. Room overlap check
    const roomOverlap = (activeBookings || []).find((b) => {
      if (b.room_id !== slot.roomId) return false;
      const bStart = new Date(b.start_time).getTime();
      const bEnd = new Date(b.end_time).getTime();
      if (isNaN(bStart) || isNaN(bEnd)) return false;
      return slot.startMs < bEnd && slot.endMs > bStart;
    });

    if (roomOverlap) {
      throw new Error(
        `ห้อง ${slot.roomId} วันที่ ${slot.date} (${slot.startTime}–${slot.endTime}) ถูกจองหรือรออนุมัติไว้แล้ว กรุณาเลือกห้องอื่นหรือเปลี่ยนเวลาเฉพาะวันนี้`
      );
    }
  }

  // 3. Check Google Calendar range conflicts
  const gcalRes = await fetch(
    `/api/calendar?startDate=${encodeURIComponent(minDate)}&endDate=${encodeURIComponent(maxDate)}`,
    { cache: "no-store" }
  );
  const gcalData = await gcalRes.json();

  if (!gcalRes.ok || gcalData.error) {
    throw new Error("ไม่สามารถตรวจสอบตาราง Google Calendar ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง");
  }

  if (gcalData.configured && Array.isArray(gcalData.events)) {
    for (const slot of parsedSlots) {
      const roomUpper = slot.roomId.toUpperCase();
      const overlap = gcalData.events.find((ev: any) => {
        const matchesRoom =
          Array.isArray(ev.roomIds) &&
          ev.roomIds.some((rid: string) => rid.toUpperCase() === roomUpper);
        if (!matchesRoom) return false;

        const evStart = new Date(ev.startTime).getTime();
        const evEnd = new Date(ev.endTime).getTime();
        if (isNaN(evStart) || isNaN(evEnd)) return false;
        return slot.startMs < evEnd && slot.endMs > evStart;
      });

      if (overlap) {
        const timeLabel = overlap.isAllDay
          ? "ตลอดทั้งวัน"
          : `${overlap.startTimeStr}–${overlap.endTimeStr} น.`;
        throw new Error(
          `ห้อง ${slot.roomId} วันที่ ${slot.date} ชนกับตาราง Google Calendar ("${overlap.title}" ${timeLabel}) กรุณาเลือกห้องอื่นหรือเปลี่ยนเวลาเฉพาะวันนี้`
        );
      }
    }
  }

  // 4. Insert all rows atomically under one batch_id
  const batchId = crypto.randomUUID();
  const batchMeta = formatBatchDurationSummary(
    parsedSlots.map((s) => ({ date: s.date, durationHours: s.durationHours }))
  );

  const bookedBy =
    user.user_metadata?.full_name || user.email.split("@")[0] || "ผู้ใช้งาน";

  const rowsToInsert = parsedSlots.map((slot) => ({
    batch_id: batchId,
    room_id: slot.roomId,
    title: cleanTitle,
    date: slot.date,
    start_time: slot.startObj.toISOString(),
    end_time: slot.endObj.toISOString(),
    duration_hours: slot.durationHours,
    people: payload.attendees,
    attendees: payload.attendees,
    booked_by: bookedBy,
    email: user.email,
    user_id: user.id,
    status: "pending",
    requester_level: payload.requesterLevel,
    purpose_type: payload.purposeType,
    course_name: payload.courseName?.trim() || null,
    contact_phone: cleanPhone,
    need_aircon: payload.needAircon,
    recurrence_type: payload.recurrenceType,
    recurrence_summary: batchMeta.summaryText,
    original_room_id:
      slot.originalRoomId && slot.originalRoomId !== slot.roomId
        ? slot.originalRoomId
        : null,
    moved_note: slot.movedNote?.trim() || null,
  }));

  const { data, error } = await supabase
    .from("bookings")
    .insert(rowsToInsert)
    .select();

  if (error) {
    throw new Error(error.message);
  }

  return { batchId, rows: data || [], summary: batchMeta };
}

export async function approveBookings(
  bookingIds: string[],
  adminEmail: string,
  adminNote?: string
) {
  if (bookingIds.length === 0) return;

  const { error } = await supabase
    .from("bookings")
    .update({
      status: "approved",
      reviewed_by: adminEmail,
      reviewed_at: new Date().toISOString(),
      admin_note: adminNote?.trim() || null,
    })
    .in("id", bookingIds);

  if (error) throw new Error(error.message);
}

export async function rejectBookings(
  bookingIds: string[],
  adminEmail: string,
  adminNote: string
) {
  if (bookingIds.length === 0) return;

  const { error } = await supabase
    .from("bookings")
    .update({
      status: "rejected",
      reviewed_by: adminEmail,
      reviewed_at: new Date().toISOString(),
      admin_note: adminNote.trim() || "ไม่ผ่านการอนุมัติจากผู้ดูแลระบบ",
    })
    .in("id", bookingIds);

  if (error) throw new Error(error.message);
}

/**
 * Auto-complete approved/legacy-checked-in bookings after end_time,
 * and auto-expire pending requests whose end_time has already passed without review.
 */
export async function autoReleaseExpiredBookings() {
  try {
    const nowMs = Date.now();

    const { data: activeBookings } = await supabase
      .from("bookings")
      .select("id, room_id, date, start_time, end_time, status")
      .in("status", [...ACTIVE_BOOKING_STATUSES]);

    if (!activeBookings || activeBookings.length === 0) return;

    for (const b of activeBookings) {
      let endMs = new Date(b.end_time).getTime();

      if (isNaN(endMs) && b.date && b.end_time) {
        endMs = new Date(`${b.date}T${b.end_time}:00+07:00`).getTime();
      }

      if (isNaN(endMs)) continue;

      if ((b.status === "approved" || b.status === "checked_in") && nowMs >= endMs) {
        await supabase.from("bookings").update({ status: "completed" }).eq("id", b.id);
        await supabase
          .from("rooms")
          .update({ status: "available", next_available: "Now" })
          .eq("id", b.room_id);
      } else if (b.status === "pending" && nowMs >= endMs) {
        await supabase
          .from("bookings")
          .update({
            status: "cancelled",
            admin_note: "คำขอหมดเวลาการใช้งานก่อนได้รับการอนุมัติ",
          })
          .eq("id", b.id);
      }
    }
  } catch (err) {
    console.error("Auto lifecycle error:", err);
  }
}
