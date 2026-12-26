import { eventEnd, isDated, type EventTime, type MaybeDated } from "./time";

// When and where an event was, until a host changed it: kept on the event (event.earlier_plans),
// oldest first, from the first change its guests have not been told of until a host tells them or
// says they know. Whoever replied before a change read the plan it replaced, so each guest is told
// against the plan they read, however often it moved between; several changes made in one sitting
// are told as one, a change taken back needs no telling, and a co-host sees what is still untold.
export type EarlierPlan = { startsAt: string; endsAt: string | null; allDay: boolean; timeZone: string; location: string; until: string };

type Planned = MaybeDated<EventTime> & { state: "draft" | "published" | "cancelled"; location: string };
type Plan = Omit<EarlierPlan, "until">;

// More changes than anyone makes before answering; past it the oldest go, and whoever read one of
// those is told against the oldest kept.
const KEPT = 50;

function planOf(event: EventTime & { location: string }): Plan {
  return { startsAt: event.startsAt.toISOString(), endsAt: event.endsAt?.toISOString() ?? null, allDay: event.allDay, timeZone: event.timeZone, location: event.location };
}

// The time a plan gave, for the pages and the mail that say what it was.
export function earlierTime(plan: Plan): EventTime {
  return { startsAt: new Date(plan.startsAt), endsAt: plan.endsAt ? new Date(plan.endsAt) : null, allDay: plan.allDay, timeZone: plan.timeZone };
}

const sameTime = (a: Plan, b: Plan) => a.startsAt === b.startsAt && a.endsAt === b.endsAt && a.allDay === b.allDay && a.timeZone === b.timeZone;

// How the event has moved since a plan: the time, the place, or both; nothing when it is where the
// plan had it.
export function movedSince(plan: Plan, event: MaybeDated<EventTime> & { location: string }): { when: boolean; where: boolean } | undefined {
  if (!isDated(event)) return undefined;
  const now = planOf(event);
  const change = { when: !sameTime(plan, now), where: plan.location !== now.location };
  return change.when || change.where ? change : undefined;
}

// The plan someone read at a moment; nothing when it is the one the page gives now.
export function planReadAt(plans: EarlierPlan[] | null, moment: Date): EarlierPlan | undefined {
  return plans?.find((plan) => moment < new Date(plan.until));
}

// What to keep once the event is saved: the plan it had, after those already kept, when the save
// moved it. Only a published event has told anybody anything, only once it has a date (picking one
// from a poll tells its voters itself), and a correction to an event that is over is nobody's news.
export function plansAfter(plans: EarlierPlan[] | null, before: Planned, after: Planned, now: Date): EarlierPlan[] | null {
  if (after.state !== "published" || !isDated(after) || eventEnd(after) <= now) return null;
  if (before.state !== "published" || !isDated(before)) return plans;
  const plan = planOf(before);
  return movedSince(plan, after) ? [...(plans ?? []), { ...plan, until: now.toISOString() }].slice(-KEPT) : plans;
}
