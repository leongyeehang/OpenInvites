import { partitionByEnd } from "@/events/time";
import type { ShelfEvent } from "./shelves";

// What waits for a host across their events, in one place on the dashboard, so that nobody has to
// open each event to find a guest left without an answer. Each line is counted from what is there and
// leads to where it is dealt with. The page draws what this returns and decides nothing itself.

export const WAITING = ["failedMail", "toApprove", "photos", "untold", "unanswered"] as const;

export type WaitingKind = (typeof WAITING)[number];

// What the database says of an event beyond its replies: email to its guests that failed, photos and
// videos waiting for approval, guests who know an earlier time or place, and people invited by name
// who have not replied. Nothing said is none.
export type WaitingFacts = Partial<Record<"failedMail" | "photos" | "untold" | "unanswered", number>>;

export type WaitingItem = { kind: WaitingKind; count: number };

export type Waiting = { event: ShelfEvent; items: WaitingItem[] };

// People who have not replied are the host's to chase only once the event is near: before then a
// guest is only taking their time.
const CHASE_DAYS = 14;
const DAY = 24 * 60 * 60 * 1000;

// One event's lines, in WAITING's order. A draft has no guests yet. An event that is cancelled or over
// asks for no answer about who is coming, but its failed mail still stands, and photos wait wherever
// the caller counted any: only where the album is open to approve them in. `anyDay` counts who has
// not replied however far off the event is, as its own Overview does: the dashboard, which is for
// every event at once, waits until it is near.
export function waitingFor(
  event: { state: ShelfEvent["state"]; startsAt: Date | null; counts: { pending: number } },
  { failedMail = 0, photos = 0, untold = 0, unanswered = 0 }: WaitingFacts,
  { over, now, anyDay = false }: { over: boolean; now: Date; anyDay?: boolean },
): WaitingItem[] {
  if (event.state === "draft") return [];
  const ahead = !over && event.state === "published";
  const near = anyDay || (event.startsAt !== null && event.startsAt.getTime() - now.getTime() <= CHASE_DAYS * DAY);
  const counts: Record<WaitingKind, number> = {
    failedMail,
    toApprove: ahead ? event.counts.pending : 0,
    photos,
    untold: ahead ? untold : 0,
    unanswered: ahead && near ? unanswered : 0,
  };
  return WAITING.flatMap((kind) => (counts[kind] > 0 ? [{ kind, count: counts[kind] }] : []));
}

// The events something waits on, as the shelves order them: the soonest first, then those over, the
// latest first.
export function waitingOn(events: ShelfEvent[], facts: Map<string, WaitingFacts>, now: Date): Waiting[] {
  const { upcoming, past } = partitionByEnd(events.filter((event) => event.state !== "draft"), now);
  const lines = (event: ShelfEvent, over: boolean): Waiting => ({ event, items: waitingFor(event, facts.get(event.id) ?? {}, { over, now }) });
  return [...upcoming.map((event) => lines(event, false)), ...past.map((event) => lines(event, true))].filter(({ items }) => items.length > 0);
}
