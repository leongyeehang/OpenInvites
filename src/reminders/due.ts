import type { Event } from "@/events/repository";
import { eventEnd, isDated, toInstant, toWallTime, type EventTime } from "@/events/time";
import type { RsvpStatus } from "@/rsvps/form";

// The fixed cadence (spec, "Automatic reminders"): a week before the start to the guests who said
// Maybe, the day before to those who said Going.
export const REMINDERS = {
  week: { daysBefore: 7, status: "maybe" },
  day: { daysBefore: 1, status: "going" },
} as const satisfies Record<string, { daysBefore: number; status: RsvpStatus }>;

export type ReminderKind = keyof typeof REMINDERS;

const KINDS: ReminderKind[] = ["week", "day"];

const DAY = 24 * 60 * 60 * 1000;

// What deciding which reminders are due needs of an event.
export type ReminderEvent = Pick<
  Event,
  "state" | "remindersEnabled" | "startsAt" | "allDay" | "timeZone" | "publishedAt" | "weekReminderSentAt" | "dayReminderSentAt"
>;

// When a reminder falls due: so many days before the start. An all-day event starts at midnight in
// its zone, and its reminders do too, counted in days of its own calendar, so a clock change in
// between moves them by nothing.
function reminderTime(event: { startsAt: Date; allDay: boolean; timeZone: string }, kind: ReminderKind): Date {
  const days = REMINDERS[kind].daysBefore;
  if (!event.allDay) return new Date(event.startsAt.getTime() - days * DAY);
  const [year, month, day] = toWallTime(event.startsAt, event.timeZone, { dateOnly: true }).split("-").map(Number);
  return toInstant(new Date(Date.UTC(year, month - 1, day - days)).toISOString().slice(0, 10), event.timeZone);
}

function sentAt(event: ReminderEvent, kind: ReminderKind): Date | null {
  return kind === "week" ? event.weekReminderSentAt : event.dayReminderSentAt;
}

// The marks a new start takes off (events/repository.ts, updateEvent): those of the reminders whose
// time is ahead again, so an event put off after its guests were told "tomorrow" reminds them once
// more the day before its new date. A reminder whose new time has passed keeps its mark.
export function remindersToRepeat(event: { startsAt: Date; allDay: boolean; timeZone: string }, now: Date): { weekReminderSentAt?: null; dayReminderSentAt?: null } {
  const ahead = (kind: ReminderKind) => reminderTime(event, kind) > now;
  return { ...(ahead("week") && { weekReminderSentAt: null }), ...(ahead("day") && { dayReminderSentAt: null }) };
}

const HOUR = 60 * 60 * 1000;

// When the guests who came are written to about the album: the first ten in the morning, in the
// event's zone, at least six hours after it ended, so a party over at two is written about that
// morning, and one over at noon the next.
export function followUpTime(event: EventTime): Date {
  const rested = eventEnd(event).getTime() + 6 * HOUR;
  const [year, month, day] = toWallTime(new Date(rested), event.timeZone, { dateOnly: true }).split("-").map(Number);
  const tenOn = (addDays: number) => toInstant(`${new Date(Date.UTC(year, month - 1, day + addDays)).toISOString().slice(0, 10)}T10:00`, event.timeZone);
  const today = tenOn(0);
  return today.getTime() >= rested ? today : tenOn(1);
}

export type FollowedUpEvent = Pick<Event, "state" | "followUpEnabled" | "followUpSentAt" | "startsAt" | "endsAt" | "allDay" | "timeZone" | "publishedAt" | "albumVisibility">;

// Whether they are written to now: once, up to two days late, about a published event whose album
// they may see; never about one published after it was over.
export function followUpDue(event: FollowedUpEvent, now: Date): boolean {
  if (event.state !== "published" || !event.followUpEnabled || event.followUpSentAt || event.albumVisibility === "hosts" || !isDated(event)) return false;
  const time = followUpTime(event);
  return time <= now && now.getTime() < time.getTime() + 2 * DAY && event.publishedAt !== null && event.publishedAt < time;
}

// Which of an event's reminders are due now (spec, "Automatic reminders"): those of a published
// event with reminders on whose time has come, less than a day ago, after the host published it,
// and that have not been sent. A reminder more than a day late would say "in a week" or "tomorrow"
// when neither is true, so it is never sent; an outage shorter than a day still delivers. One whose
// time came before the event was published is never sent either, so an event published five days
// out sends no week reminder.
export function remindersDue(event: ReminderEvent, now: Date): ReminderKind[] {
  const { publishedAt, startsAt } = event;
  if (event.state !== "published" || !event.remindersEnabled || !publishedAt || !startsAt) return [];
  return KINDS.filter((kind) => {
    const time = reminderTime({ ...event, startsAt }, kind);
    return time <= now && now.getTime() < time.getTime() + DAY && publishedAt < time && sentAt(event, kind) === null;
  });
}
