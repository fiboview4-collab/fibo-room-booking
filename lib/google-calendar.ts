export interface GoogleCalendarEventItem {
  id: string;
  calendarId: string;
  calendarName: string;
  roomIds: string[];
  title: string;
  location?: string;
  dateStr: string;
  startTime: string;
  endTime: string;
  isAllDay: boolean;
  startHour: number;
  endHour: number;
  startTimeStr: string;
  endTimeStr: string;
}

const BANGKOK_TZ = "Asia/Bangkok";

/**
 * Format an ISO timestamp into YYYY-MM-DD, HH:MM and decimal hour in Asia/Bangkok timezone
 * so Vercel (UTC) and local machines produce identical schedule hours.
 */
function parseBangkokDateTime(isoOrDate: string): {
  dateStr: string;
  hourDecimal: number;
  timeStr: string;
} {
  const date = new Date(isoOrDate);
  const dateStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: BANGKOK_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: BANGKOK_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  const normalizedHour = hour === 24 ? 0 : hour;

  return {
    dateStr,
    hourDecimal: normalizedHour + minute / 60,
    timeStr: `${String(normalizedHour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

function addDaysIso(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().split("T")[0];
}

/**
 * Extract normalized room IDs (e.g. ["FB301", "FB302"]) from a calendar name or event text.
 * Supports formats like "FB 202 : ห้องอบรม", "FB 301-302 : Studio", "FB702 : ห้องเอนกประสงค์".
 */
export function extractRoomIds(text: string): string[] {
  const results = new Set<string>();
  const regex = /\bFB\s*(\d{3})(?:\s*[-–]\s*(\d{1,3}))?/gi;

  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const first = match[1];
    results.add(`FB${first}`);

    if (match[2]) {
      const secondRaw = match[2];
      const second =
        secondRaw.length < first.length
          ? `${first.slice(0, first.length - secondRaw.length)}${secondRaw}`
          : secondRaw;
      results.add(`FB${second}`);
      results.add(`FB${first}-${second}`);
    }
  }

  return Array.from(results);
}

/**
 * Exchange the stored GOOGLE_REFRESH_TOKEN for a short-lived Google OAuth access token.
 */
export async function getGoogleAccessToken(): Promise<string> {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN;

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("Missing GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, or GOOGLE_REFRESH_TOKEN");
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google token refresh failed (${res.status}): ${errText}`);
  }

  const data = await res.json();
  return data.access_token as string;
}

interface RawCalendarListEntry {
  id: string;
  summary?: string;
}

interface RawCalendarEvent {
  id: string;
  status?: string;
  summary?: string;
  location?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

/**
 * Fetch all Google Calendar events across FIBO room calendars for an inclusive date range (YYYY-MM-DD).
 */
export async function fetchGoogleCalendarEventsForRange(
  startDateStr: string,
  endDateStr: string
): Promise<GoogleCalendarEventItem[]> {
  const accessToken = await getGoogleAccessToken();

  const listRes = await fetch(
    "https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader",
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    }
  );

  if (!listRes.ok) {
    const errText = await listRes.text();
    throw new Error(`Failed to fetch calendarList (${listRes.status}): ${errText}`);
  }

  const listData = await listRes.json();
  const calendars: RawCalendarListEntry[] = listData.items || [];

  const targetCalendars = calendars.filter((cal) => {
    const name = cal.summary || "";
    if (cal.id.includes("#holiday@") || cal.id.includes("#contacts@")) return false;
    return /\bFB\s*\d{3}/i.test(name) || /fiboview/i.test(name);
  });

  const timeMin = encodeURIComponent(`${startDateStr}T00:00:00+07:00`);
  const timeMax = encodeURIComponent(`${endDateStr}T23:59:59+07:00`);

  const perCalendarResults = await Promise.all(
    targetCalendars.map(async (cal) => {
      const calName = cal.summary || cal.id;
      const calRoomIds = extractRoomIds(calName);

      const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
        cal.id
      )}/events?singleEvents=true&orderBy=startTime&maxResults=2500&timeMin=${timeMin}&timeMax=${timeMax}`;

      const evRes = await fetch(url, {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      });

      if (!evRes.ok) {
        console.error(`Failed to fetch events for ${calName}:`, evRes.status);
        return [];
      }

      const evData = await evRes.json();
      const rawEvents: RawCalendarEvent[] = evData.items || [];
      const items: GoogleCalendarEventItem[] = [];

      for (const ev of rawEvents) {
        if (ev.status === "cancelled") continue;

        const isAllDay = Boolean(ev.start?.date && !ev.start?.dateTime);
        const title = ev.summary || "ไม่ระบุหัวข้อ";
        const eventRoomIds =
          calRoomIds.length > 0
            ? calRoomIds
            : extractRoomIds(`${title} ${ev.location || ""}`);

        if (isAllDay && ev.start?.date) {
          const evStartDate = ev.start.date;
          const evEndDateExclusive = ev.end?.date || addDaysIso(evStartDate, 1);
          const loopStart = evStartDate > startDateStr ? evStartDate : startDateStr;
          const rangeCapEnd = addDaysIso(endDateStr, 1);
          const loopEnd = evEndDateExclusive < rangeCapEnd ? evEndDateExclusive : rangeCapEnd;

          let cursor = loopStart;
          let guard = 0;
          while (cursor < loopEnd && guard < 200) {
            items.push({
              id: `${cal.id}::${ev.id}::${cursor}`,
              calendarId: cal.id,
              calendarName: calName,
              roomIds: eventRoomIds,
              title,
              location: ev.location,
              dateStr: cursor,
              startTime: `${cursor}T00:00:00+07:00`,
              endTime: `${cursor}T23:59:59+07:00`,
              isAllDay: true,
              startHour: 8,
              endHour: 20,
              startTimeStr: "08:00",
              endTimeStr: "20:00",
            });
            cursor = addDaysIso(cursor, 1);
            guard += 1;
          }
        } else {
          const startIso = ev.start?.dateTime || `${startDateStr}T08:00:00+07:00`;
          const endIso = ev.end?.dateTime || `${startDateStr}T20:00:00+07:00`;
          const startParsed = parseBangkokDateTime(startIso);
          const endParsed = parseBangkokDateTime(endIso);

          items.push({
            id: `${cal.id}::${ev.id}`,
            calendarId: cal.id,
            calendarName: calName,
            roomIds: eventRoomIds,
            title,
            location: ev.location,
            dateStr: startParsed.dateStr,
            startTime: startIso,
            endTime: endIso,
            isAllDay: false,
            startHour: startParsed.hourDecimal,
            endHour:
              endParsed.hourDecimal > startParsed.hourDecimal
                ? endParsed.hourDecimal
                : startParsed.hourDecimal + 1,
            startTimeStr: startParsed.timeStr,
            endTimeStr: endParsed.timeStr,
          });
        }
      }

      return items;
    })
  );

  return perCalendarResults.flat().sort((a, b) => {
    if (a.dateStr !== b.dateStr) return a.dateStr.localeCompare(b.dateStr);
    return a.startHour - b.startHour;
  });
}

/**
 * Fetch all Google Calendar events for a single YYYY-MM-DD date across FIBO room calendars.
 */
export async function fetchGoogleCalendarEventsForDate(
  dateStr: string
): Promise<GoogleCalendarEventItem[]> {
  return fetchGoogleCalendarEventsForRange(dateStr, dateStr);
}
