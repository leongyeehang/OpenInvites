import type { Event } from "@/events/repository";
import { eventEnd, isDated } from "@/events/time";
import { parseArrangement, sectionOn } from "@/sections";

// Whether guests may still say what they bring: while the event is on, until it is over, and the
// host has the section on the page.
export function takesBring(event: Pick<Event, "state" | "startsAt" | "endsAt" | "allDay" | "timeZone" | "sections">, now: Date): boolean {
  return event.state === "published" && sectionOn(parseArrangement(event.sections), "bring") && !(isDated(event) && eventEnd(event) < now);
}
