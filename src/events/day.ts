import { eventEnd, toInstant, toWallTime, type EventTime } from "./time";

// Where a guest's page stands on the event's day (0.13 spec): before it, on the day and still ahead,
// happening, or over. The day is the event's own, wherever the guest is.
export type DayPhase = "before" | "today" | "now" | "after";

const HOUR = 3_600_000;

// Until when the event is taken to be happening. Its end, where the host gave one. Where they did
// not, nobody knows, and a page that said "This has ended" as it began would be wrong for everyone
// there: so until the day is out, and for six hours at least, since a party that starts at eleven
// goes on past midnight.
export function happeningUntil(time: EventTime): Date {
  if (time.endsAt || time.allDay) return eventEnd(time);
  const midnight = eventEnd({ ...time, allDay: true });
  return new Date(Math.max(midnight.getTime(), time.startsAt.getTime() + 6 * HOUR));
}

export function dayPhase(time: EventTime, now: Date): DayPhase {
  if (now >= happeningUntil(time)) return "after";
  if (now >= time.startsAt) return "now";
  const morning = toInstant(`${toWallTime(time.startsAt, time.timeZone, { dateOnly: true })}T00:00`, time.timeZone);
  return now >= morning ? "today" : "before";
}
