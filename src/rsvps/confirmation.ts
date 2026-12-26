import type { Event } from "@/events/repository";
import { formatWhen, isDated } from "@/events/time";
import type { Translator } from "@/locale/messages";
import type { Locale } from "@/locale/resolve-locale";
import type { GuestMailContent } from "@/mail/guest-mail";
import type { Approval } from "./admission";
import type { SavedStatus } from "./form";

// Whether a guest's save is confirmed by email: when it gives an email the reply did not have, so
// once for each address, unless they can't come, since they asked for nothing (audience.ts,
// approvalAudience, leaves them out for the same reason), or the host has declined them. One who
// could not come and now can is confirmed then, as they have had no email yet. Any other change of
// mind is not confirmed again: the link they were sent still works.
export function confirmsReply(input: { status: SavedStatus; email?: string | null }, previous: { status: SavedStatus; email: string | null; approval: Approval } | undefined): boolean {
  return previous?.approval !== "declined" && !!input.email && input.status !== "cant" && (input.email !== previous?.email || previous?.status === "cant");
}

// The email that confirms a reply: what the host has from them, when and where, and their own link,
// which changes the reply and tells the event page who they are on any device. Until 0.9 that link
// was shown once, on the device they replied from. Written in the transaction that saves the reply
// (repository.ts, saveRsvp), the only moment its token is known.
export function confirmationMail(
  event: Pick<Event, "title" | "startsAt" | "endsAt" | "allDay" | "timeZone" | "location">,
  reply: { name: string; status: SavedStatus; approval: Approval; plusOnes: number; locale: Locale },
  editLink: string,
  t: Translator,
): GuestMailContent {
  const values = {
    name: reply.name,
    title: event.title,
    state: reply.approval === "pending" ? "pending" : reply.status,
    plusOnes: reply.plusOnes,
    dated: isDated(event) ? "yes" : "no",
    when: isDated(event) ? formatWhen(event, reply.locale) : "",
    located: event.location ? "yes" : "no",
    location: event.location,
    url: editLink,
  };
  return { subject: t("Mail.confirmation.subject", values), body: t("Mail.confirmation.body", values) };
}
