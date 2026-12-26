import { basicDateIn, detailsOf, utcStamp, type CalendarEvent } from "./calendar";

// RFC 5545 reserves these inside a value.
function escaped(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

// No line may run past 75 octets; the rest continues on the next one after a single space.
function folded(line: string): string[] {
  const octets = [...new TextEncoder().encode(line)];
  if (octets.length <= 75) return [line];

  const decoder = new TextDecoder();
  const parts: string[] = [];
  let at = 0;
  while (at < octets.length) {
    // The first line takes 75, each continuation 74, because the space counts.
    const take = parts.length === 0 ? 75 : 74;
    let end = Math.min(at + take, octets.length);
    // Never split a character in half.
    while (end > at && end < octets.length && (octets[end] & 0xc0) === 0x80) end -= 1;
    parts.push((parts.length === 0 ? "" : " ") + decoder.decode(new Uint8Array(octets.slice(at, end))));
    at = end;
  }
  return parts;
}

// The entry's revision, which only has to rise with every change: the seconds from the start of 2026,
// before any event was made here, to the event's last change.
function revisionOf(updatedAt: Date): number {
  return Math.max(0, Math.floor((updatedAt.getTime() - Date.UTC(2026, 0, 1)) / 1000));
}

// What a calendar that follows the event is told of it; a file downloaded once does not say.
export type EntryStatus = "CONFIRMED" | "TENTATIVE" | "CANCELLED";

// The event's entry (spec, "Calendar"): a stable identifier, the times, the title,
// the place, the description, and the link back to the invitation.
function entryOf(event: CalendarEvent & { updatedAt: Date }, link: string, now: Date, status?: EntryStatus): string[] {
  const when = event.allDay
    ? [
        `DTSTART;VALUE=DATE:${basicDateIn(event.startsAt, event.timeZone)}`,
        // An all-day entry ends the day after its last, which is how calendars read it.
        `DTEND;VALUE=DATE:${basicDateIn(event.endsAt ?? event.startsAt, event.timeZone, 1)}`,
      ]
    : [`DTSTART:${utcStamp(event.startsAt)}`, ...(event.endsAt ? [`DTEND:${utcStamp(event.endsAt)}`] : [])];

  const description = detailsOf(event, link);
  return [
    "BEGIN:VEVENT",
    `UID:${event.id}@openinvites`,
    `DTSTAMP:${utcStamp(now)}`,
    // Which of two copies of the entry is the newer, so a calendar given the file again after the
    // host moved the event replaces what it has (RFC 5545, 3.8.7.3 and 3.8.7.4).
    `LAST-MODIFIED:${utcStamp(event.updatedAt)}`,
    `SEQUENCE:${revisionOf(event.updatedAt)}`,
    ...when,
    `SUMMARY:${escaped(event.title)}`,
    ...(event.location ? [`LOCATION:${escaped(event.location)}`] : []),
    `DESCRIPTION:${escaped(description)}`,
    `URL:${link}`,
    ...(status ? [`STATUS:${status}`] : []),
    "END:VEVENT",
  ];
}

function calendarOf(lines: string[]): string {
  const all = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//OpenInvites//EN", "CALSCALE:GREGORIAN", ...lines, "END:VCALENDAR"];
  return `${all.flatMap(folded).join("\r\n")}\r\n`;
}

// The event as a calendar file, to download once.
export function buildIcs(event: CalendarEvent & { updatedAt: Date }, link: string, now: Date): string {
  return calendarOf(entryOf(event, link, now));
}

// How often a calendar that follows an event is asked to look again. An app may keep its own time
// all the same: Google's is up to a day.
const LOOK_AGAIN = "PT4H";

// The event as a calendar that a guest's own follows (feed.ts), named after it. With no entry it
// holds nothing, so the entry leaves the guest's calendar.
export function buildFeed(name: string, entry?: { event: CalendarEvent & { updatedAt: Date }; link: string; status: EntryStatus }, now = new Date()): string {
  return calendarOf([
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escaped(name)}`,
    `REFRESH-INTERVAL;VALUE=DURATION:${LOOK_AGAIN}`,
    `X-PUBLISHED-TTL:${LOOK_AGAIN}`,
    ...(entry ? entryOf(entry.event, entry.link, now, entry.status) : []),
  ]);
}
