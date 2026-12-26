import { getTranslations } from "next-intl/server";
import { after } from "next/server";
import { eventHosts } from "@/events/hosts";
import type { Event } from "@/events/repository";
import { baseUrl } from "@/instance/env";
import { isMailConfigured } from "@/mail/config";
import { queueMail } from "@/mail/outbox";
import { kickMailWorker } from "@/mail/worker";
import { tellWebhooks } from "@/webhooks";
import type { Approval } from "./admission";
import type { SavedStatus } from "./form";
import { rsvpNotice } from "./notice";

// Webhooks hear of a change the hosts' email leaves out, such as one more plus-one.
async function tellOfRsvp(eventId: string, previous: RsvpShown | undefined, stands: RsvpShown | undefined): Promise<void> {
  if (!stands) {
    if (previous) await tellWebhooks(eventId, "reply.removed", { reply: previous });
  } else if (!previous || (["name", "status", "approval", "plusOnes"] as const).some((key) => previous[key] !== stands[key])) {
    await tellWebhooks(eventId, "reply.saved", { reply: stands, previous });
  }
}

// What the hosts' email says of an RSVP, and whether it waits for their approval.
type RsvpShown = { name: string; status: SavedStatus; approval: Approval; plusOnes: number };

// Emails every host of the event about one RSVP, given as it was and as it is now (undefined where
// there was none), when the change is one they are told of (notice.ts), the event has it on, and
// the instance has mail (spec, "Host notifications"). The mail is in the event's language: the
// request queueing it is a guest's, or one host's on behalf of them all. It never throws: the RSVP
// is already saved, and a failure here must not tell the guest otherwise, so it is logged instead.
// The webhooks are told of any change at all, and of the RSVP as it `stands`, which is not what was
// written when that opened a place on the waitlist for the same guest.
export async function notifyHostsOfRsvp(
  event: Pick<Event, "id" | "title" | "notifyOnRsvp" | "locale">,
  previous: RsvpShown | undefined,
  current: RsvpShown | undefined,
  stands: RsvpShown | undefined = current,
): Promise<void> {
  await tellOfRsvp(event.id, previous, stands);
  const notice = rsvpNotice(previous ?? null, current ?? null);
  const rsvp = current ?? previous;
  if (!notice || !rsvp || !event.notifyOnRsvp || !isMailConfigured()) return;

  try {
    const t = await getTranslations({ locale: event.locale, namespace: "Mail.rsvpReply" });
    const values = {
      name: rsvp.name,
      title: event.title,
      status: t(`status.${rsvp.status}`),
      plusOnes: rsvp.plusOnes,
      // The whole party, as the waitlist counts it: the guest and their plus-ones.
      party: 1 + rsvp.plusOnes,
      url: `${baseUrl()}/events/${event.id}/people`,
    };
    const subject = t(`subject.${notice}`, values);
    const text = t(`body.${notice}`, values);
    const hosts = await eventHosts(event.id);
    await queueMail(hosts.map((host) => ({ eventId: event.id, to: host.email, subject, text })));
    after(kickMailWorker);
  } catch (error) {
    console.error(`Mail: could not queue the hosts' email about an RSVP to event ${event.id}:`, error);
  }
}
