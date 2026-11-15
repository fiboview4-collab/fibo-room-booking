import { NextRequest, NextResponse } from "next/server";
import { fetchGoogleCalendarEventsForDate } from "@/lib/google-calendar";

function getTodayBangkok(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const dateParam = searchParams.get("date");
  const dateStr =
    dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
      ? dateParam
      : getTodayBangkok();

  if (
    !process.env.GOOGLE_CLIENT_ID ||
    !process.env.GOOGLE_CLIENT_SECRET ||
    !process.env.GOOGLE_REFRESH_TOKEN
  ) {
    return NextResponse.json({
      configured: false,
      date: dateStr,
      events: [],
      message: "ยังไม่ได้ตั้งค่า GOOGLE_REFRESH_TOKEN",
    });
  }

  try {
    const events = await fetchGoogleCalendarEventsForDate(dateStr);
    return NextResponse.json({
      configured: true,
      date: dateStr,
      events,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("Google Calendar API error:", message);
    return NextResponse.json(
      {
        configured: true,
        date: dateStr,
        events: [],
        error: message,
      },
      { status: 500 }
    );
  }
}
