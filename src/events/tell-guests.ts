import { and, eq } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import { event } from "@/db/schema";
import { hostedBy } from "@/hosts/repository";
import { inviteUrl } from "@/invites/invite";
import { listInvitedUnreplied } from "@/invites/repository";
import { isMailConfigured } from "@/mail/config";
import { guestMails, type MailedGuest } from "@/mail/guest-mail";
import { queueMail } from "@/mail/outbox";
import { cancellationAudience } from "@/rsvps/cancellation";
import { listMailableRsvps } from "@/rsvps/repository";
import { planChangeMail, planChangeValues } from "./plan-change-mail";
import type { Event } from "./repository";
import { eventUrl } from "./slug";
import { eventEnd, isDated } from "./time";
import { movedSince, planReadAt, type EarlierPlan } from "./told-plan";

type Told = MailedGuest & { url: string; known: EarlierPlan };
type Change = { replied: Told[]; invited: Told[]; noEmail: number; known: EarlierPlan | undefined };

// Who has yet to hear of a change: whoever would be told of a cancellation (rsvps/cancellation.ts)
// and whoever was sent an invitation and has not replied, when the plan they read is not the one the
// event has; each with the plan they read. Beside those who can be emailed, how many replies left no
// address, whom the host must tell some other way; and the oldest plan any of them read.
async function audience(found: Event, db: Db): Promise<Change> {
  const plans = found.earlierPlans;
  const behind = <T,>(guest: T, read: Date | null): (T & { known: EarlierPlan })[] => {
    const known = read ? planReadAt(plans, read) : undefined;
    return known && movedSince(known, found) ? [{ ...guest, known }] : [];
  };
  const all = await listMailableRsvps(found.id, db);
  const replies = all.flatMap((reply) => behind(reply, reply.repliedAt)).filter((reply) => reply.status !== "cant" && reply.approval !== "declined");
  const url = eventUrl(found);
  const replied = cancellationAudience(replies).map((reply) => ({ ...reply, url: reply.inviteToken ? inviteUrl(reply.inviteToken) : url }));
  // Someone may have replied through the event's own link rather than their invite: they are told, or
  // know, as a guest.
  const answered = new Set(all.map(({ email }) => email?.toLowerCase()));
  const invited = (await listInvitedUnreplied(found.id, db)).filter(({ email }) => !answered.has(email.toLowerCase())).flatMap((invite) => behind(invite, invite.sentAt)).map((invite) => ({ ...invite, locale: found.locale, url: inviteUrl(invite.token) }));
  const known = [...replies, ...invited].map((guest) => guest.known).sort((a, b) => a.until.localeCompare(b.until))[0];
  return { replied, invited, noEmail: replies.length - replied.length, known };
}

// A change is news until the event is over or called off.
const worthTelling = (found: Pick<Event, "state" | "startsAt" | "endsAt" | "allDay" | "timeZone">) => found.state === "published" && isDated(found) && eventEnd(found) > new Date();

// What the editor offers after a new time or place: how many can be emailed about it, how many
// cannot, and the plan it says the guests still have. Nothing when nobody is behind.
export type Untold = { mailable: number; unreachable: number; known: EarlierPlan };

export async function untoldGuests(found: Event): Promise<Untold | undefined> {
  if (!found.earlierPlans || !worthTelling(found)) return undefined;
  const { replied, invited, noEmail, known } = await audience(found, getDb());
  if (!known) return undefined;
  const mailable = replied.length + invited.length;
  return isMailConfigured() ? { mailable, unreachable: noEmail, known } : { mailable: 0, unreachable: noEmail + mailable, known };
}

// Emails them, each in their own language, and forgets the earlier plans, in one transaction under
// the event's lock: pressed twice, or by two hosts, it is sent once. How many were emailed.
export async function tellGuestsOfChange(hostId: string, eventId: string): Promise<number> {
  return getDb().transaction(async (tx) => {
    const [found] = await tx
      .select()
      .from(event)
      .where(and(eq(event.id, eventId), hostedBy(hostId)))
      .for("no key update");
    if (!found?.earlierPlans || !worthTelling(found)) return 0;
    const { replied, invited } = await audience(found as Event, tx);
    const write = (guest: Told, t: Parameters<typeof planChangeMail>[1]) => planChangeMail(planChangeValues(found, guest.known, guest.locale, guest.url)!, t);
    await queueMail([...(await guestMails(found, replied, write, "planChange")), ...(await guestMails(found, invited, write, "planChange", "Mail.invitationFooter"))], tx);
    await tx.update(event).set({ earlierPlans: null }).where(eq(event.id, found.id));
    return replied.length + invited.length;
  });
}

// "They already know": what the page says now is what the guests are taken to have read.
export async function markPlanTold(hostId: string, eventId: string): Promise<void> {
  await getDb().update(event).set({ earlierPlans: null }).where(and(eq(event.id, eventId), hostedBy(hostId)));
}
