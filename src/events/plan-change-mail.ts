import type { Translator } from "@/locale/messages";
import type { Locale } from "@/locale/resolve-locale";
import type { GuestMailContent } from "@/mail/guest-mail";
import type { Event } from "./repository";
import { formatWhen, isDated } from "./time";
import { earlierTime, movedSince, type EarlierPlan } from "./told-plan";

// The words for a new time or place, each beside what it was, in one language: for the email, for
// the message a host copies into a chat, and for the notice that offers both. Nothing for someone who
// read the plan the event has.
export function planChangeValues(event: Pick<Event, "title" | "startsAt" | "endsAt" | "allDay" | "timeZone" | "location">, known: EarlierPlan, locale: Locale, url: string) {
  const change = movedSince(known, event);
  if (!change || !isDated(event)) return undefined;
  return {
    title: event.title,
    changed: change.when && change.where ? "both" : change.when ? "when" : "where",
    when: formatWhen(event, locale),
    whenBefore: formatWhen(earlierTime(known), locale),
    located: event.location ? "yes" : "no",
    location: event.location,
    locatedBefore: known.location ? "yes" : "no",
    locationBefore: known.location,
    url,
  };
}

export type PlanChangeValues = NonNullable<ReturnType<typeof planChangeValues>>;

export function planChangeMail(values: PlanChangeValues, t: Translator): GuestMailContent {
  return { subject: t("Mail.planChanged.subject", values), body: t("Mail.planChanged.body", values) };
}
