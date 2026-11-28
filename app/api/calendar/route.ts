import { NextRequest, NextResponse } from "next/server";
import {
  fetchGoogleCalendarEventsForDate,
  fetchGoogleCalendarEventsForRange,
} from "@/lib/google-calendar";

function getTodayBangkok(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function clampRangeEnd(startStr: string, endStr: string, maxDays = 185): string {
  const [sy, sm, sd] = startStr.split("-").map(Number);
  const [ey, em, ed] = endStr.split("-").map(Number);
  const startDt = Date.UTC(sy, sm - 1, sd);
  const endDt = Date.UTC(ey, em - 1, ed);
  if (endDt < startDt) return startStr;
  const maxDt = startDt + maxDays * 86400000;
  if (endDt > maxDt) {
    return new Date(maxDt).toISOString().split("T")[0];
  }
  return endStr;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const startParam = searchParams.get("startDate");
  const endParam = searchParams.get("endDate");
  const dateParam = searchParams.get("date");

  const isRange =
    startParam &&
    endParam &&
    /^\d{4}-\d{2}-\d{2}$/.test(startParam) &&
    /^\d{4}-\d{2}-\d{2}$/.test(endParam);

  const dateStr =
    dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
      ? dateParam
      : getTodayBangkok();

  const effectiveStart = isRange ? startParam : dateStr;
  const effectiveEnd = isRange ? clampRangeEnd(startParam, endParam) : dateStr;

  if (
    !process.env.GOOGLE_CLIENT_ID ||
    !process.env.GOOGLE_CLIENT_SECRET ||
    !process.env.GOOGLE_REFRESH_TOKEN
  ) {
    return NextResponse.json({
      configured: false,
      date: effectiveStart,
      startDate: effectiveStart,
      endDate: effectiveEnd,
      events: [],
      message: "ยังไม่ได้ตั้งค่า GOOGLE_REFRESH_TOKEN",
    });
  }

  try {
    const events = isRange
      ? await fetchGoogleCalendarEventsForRange(effectiveStart, effectiveEnd)
      : await fetchGoogleCalendarEventsForDate(dateStr);

    return NextResponse.json({
      configured: true,
      date: effectiveStart,
      startDate: effectiveStart,
      endDate: effectiveEnd,
      events,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("Google Calendar API error:", message);
    return NextResponse.json(
      {
        configured: true,
        date: effectiveStart,
        startDate: effectiveStart,
        endDate: effectiveEnd,
        events: [],
        error: message,
      },
      { status: 500 }
    );
  }
}
